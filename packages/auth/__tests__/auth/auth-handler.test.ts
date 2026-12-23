// @vitest-environment node
/**
 * The real auth config through Better Auth's HTTP handler: OIDC sign-in
 * against a fake identity provider that signs RS256 ID tokens, sign-out, API
 * keys, account deletion and rate limits, with a real Valkey for state, sessions
 * and counters. Better Auth's memory adapter stands in for Postgres, so the
 * encrypted-email adapter runs as shipped.
 */
import { randomBytes } from "node:crypto";
import type { StartedValkeyContainer } from "@testcontainers/valkey";
import { splitSetCookieHeader } from "better-auth/cookies";
import Valkey from "ioredis";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { authSecret, initMasterKey } from "@norish/config/crypto";
import { openBase64MasterKey } from "@norish/config/testing";
import {
  CONTAINER_START_TIMEOUT_MS,
  startValkey,
  valkeyUrl,
} from "@norish/shared-server/__tests__/helpers/valkey";
import { getValkeyConnectionOptions } from "@norish/shared-server/valkey/client";
import { DEMO_REFUSAL } from "@norish/shared/contracts/demo";

import type { Identity } from "../helpers/identity-provider";
import { deleteSessionsAndVerifications } from "../../src/secondary-storage";
import { createIdentityProvider, IDP_CLIENT_ID } from "../helpers/identity-provider";

const { store, client, registration, serverConfig, admins } = vi.hoisted(() => ({
  store: { user: [], session: [], account: [], verification: [], apikey: [] } as Record<
    string,
    unknown[]
  >,
  client: { valkey: null as unknown },
  registration: { enabled: true },
  // What the sign-in page reads to offer a method.
  serverConfig: {} as Record<string, unknown>,
  admins: new Set<string>(),
}));

vi.mock("better-auth/adapters/drizzle", async () => {
  const { memoryAdapter } = await import("better-auth/adapters/memory");

  return { drizzleAdapter: () => memoryAdapter(store) };
});

vi.mock("@norish/db/drizzle", () => ({ db: {} }));
vi.mock("@norish/db/repositories/api-keys", () => ({ setApiKeyAuthService: vi.fn() }));
vi.mock("@norish/db/repositories/server-config", () => ({
  setConfig: vi.fn(),
  getConfig: async (key: string) => serverConfig[key] ?? null,
}));
vi.mock("@norish/db/repositories/users", async () => {
  const { decrypt } = await import("@norish/config/crypto");
  const open = (value: string | null) => (value ? decrypt(value) : null);

  return {
    countUsers: vi.fn().mockResolvedValue(2),
    // The repository's read, of the row the memory adapter holds in place of Postgres.
    getAdapterUserById: async (userId: string) => {
      const rows = store.user as { id: string; email: string; name: string; image: string }[];
      const user = rows.find((row) => row.id === userId);

      return (
        user && {
          ...user,
          email: decrypt(user.email),
          name: open(user.name),
          image: open(user.image),
        }
      );
    },
    isUserServerOwner: async () => false,
    setUserAdminStatus: async (userId: string, isAdmin: boolean) => {
      if (isAdmin) admins.add(userId);
      else admins.delete(userId);
    },
  };
});
vi.mock("@norish/db/repositories/households", () => ({
  getHouseholdForUser: vi.fn(),
  deleteAccount: vi.fn(async () => ({
    householdId: null,
    householdErased: false,
    successorId: null,
    memberIds: [],
    recipeIds: [],
    cookbookIds: [],
    notes: [],
  })),
}));
vi.mock("@norish/shared-server/config/server-config-loader", () => ({
  isRegistrationEnabled: async () => registration.enabled,
}));
vi.mock("@norish/shared-server/media/avatar-cleanup", () => ({ sweepUserAvatars: vi.fn() }));
vi.mock("@norish/shared-server/realtime/household-membership", () => ({
  announceMembershipChange: vi.fn(),
}));
vi.mock("@norish/shared-server/logger", () => {
  const logger = { info: vi.fn(), debug: vi.fn(), warn: vi.fn(), error: vi.fn() };

  return { authLogger: logger, trpcLogger: logger, createLogger: () => logger };
});
vi.mock("@norish/shared-server/valkey/client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@norish/shared-server/valkey/client")>()),
  getPublisherClient: async () => client.valkey,
}));

const AUTH_URL = "http://localhost:3000";
const CALLBACK = `${AUTH_URL}/api/auth/callback/oidc`;
const idp = createIdentityProvider();
let container: StartedValkeyContainer;
let valkey: Valkey;
let issuer: string;

type AuthModule = typeof import("@norish/auth/auth");
let authModule: AuthModule;

function cookiesFrom(response: Response, previous = ""): string {
  const jar = new Map(
    previous
      .split("; ")
      .filter(Boolean)
      .map((pair) => pair.split("=") as [string, string])
  );

  for (const cookie of response.headers.getSetCookie()) {
    const [pair = ""] = cookie.split(";");
    const index = pair.indexOf("=");

    jar.set(pair.slice(0, index), pair.slice(index + 1));
  }

  return [...jar].map(([name, value]) => `${name}=${value}`).join("; ");
}

function post(path: string, body: unknown, cookie = "", forwardedFor = "203.0.113.7"): Request {
  return new Request(`${AUTH_URL}/api/auth${path}`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      origin: AUTH_URL,
      "x-forwarded-for": forwardedFor,
      ...(cookie ? { cookie } : {}),
    },
    body: JSON.stringify(body),
  });
}

/** Clicks the provider button, signs in at the provider and lands back on Norish. */
async function signInWithOIDC(identity: Identity, options?: { forged?: boolean }) {
  const { auth } = authModule;
  const start = await auth.handler(
    post("/sign-in/social", { provider: "oidc", callbackURL: "/", errorCallbackURL: "/auth-error" })
  );
  const { url } = (await start.json()) as { url: string };
  const authorizationUrl = new URL(url);
  const callback = idp.authorize(authorizationUrl, identity, options);
  const response = await auth.handler(
    new Request(callback, { headers: { cookie: cookiesFrom(start) } })
  );

  return { authorizationUrl, response, cookie: cookiesFrom(response) };
}

async function sessionFor(cookie: string) {
  return authModule.auth.api.getSession({ headers: new Headers({ cookie }) });
}

/** Signs up with a password, as the person who later adds other methods. */
async function signUpWithPassword(email = "ada@norish.test") {
  const response = await authModule.auth.handler(
    post("/sign-up/email", { email, password: "ada-password-1", name: "Ada" })
  );

  expect(response.status).toBe(200);

  const cookie = cookiesFrom(response);

  return { cookie, userId: (await sessionFor(cookie))?.user.id ?? "" };
}

/** Presses "Add" on the card for OIDC and signs in at the provider. */
async function addOIDC(cookie: string, identity: Identity) {
  const start = await authModule.auth.handler(
    post(
      "/link-social",
      { provider: "oidc", callbackURL: "/settings", errorCallbackURL: "/settings" },
      cookie
    )
  );

  if (!start.ok) return start;

  const { url } = (await start.json()) as { url: string };
  const callback = idp.authorize(new URL(url), identity);

  return authModule.auth.handler(
    new Request(callback, { headers: { cookie: cookiesFrom(start, cookie) } })
  );
}

async function providersOf(userId: string) {
  const ctx = await context();

  return (await ctx.internalAdapter.findAccounts(userId)).map((a) => a.providerId).sort();
}

async function removeMethod(cookie: string, providerId: string) {
  const ctx = await context();
  const session = await sessionFor(cookie);
  const accounts = await ctx.internalAdapter.findAccounts(session?.user.id ?? "");
  const account = accounts.find((a) => a.providerId === providerId);

  return authModule.auth.handler(post("/unlink-account", { accountId: account?.id }, cookie));
}

async function context() {
  return authModule.auth.$context;
}

async function importAuth(): Promise<AuthModule> {
  vi.resetModules();

  const { setAuthProviderCache } = await import("@norish/auth/provider-cache");

  setAuthProviderCache({
    github: { clientId: "github-id", clientSecret: "github-secret", isOverridden: false },
    google: { clientId: "google-id", clientSecret: "google-secret", isOverridden: false },
    oidc: {
      name: "Test IdP",
      issuer,
      clientId: IDP_CLIENT_ID,
      clientSecret: "secret",
      isOverridden: false,
      claimConfig: {
        enabled: true,
        scopes: [],
        groupsClaim: "groups",
        adminGroup: "norish_admin",
        householdPrefix: "norish_household_",
      },
    },
    passwordEnabled: true,
  });

  return import("@norish/auth/auth");
}

beforeAll(async () => {
  vi.stubEnv("NODE_ENV", "production");
  // Vitest sets TEST, which turns Better Auth's origin check off.
  vi.stubEnv("TEST", "false");
  vi.stubEnv("AUTH_URL", AUTH_URL);
  vi.stubEnv("AUTH_RATE_LIMIT_ENABLED", "true");
  vi.stubEnv("TRUSTED_PROXIES", "10.0.0.0/24");
  container = await startValkey();
  valkey = new Valkey(getValkeyConnectionOptions(valkeyUrl(container)));
  client.valkey = valkey;
  issuer = await idp.start();
  authModule = await importAuth();
}, CONTAINER_START_TIMEOUT_MS);

afterAll(async () => {
  vi.unstubAllEnvs();
  await idp.stop();
  await valkey?.quit();
  await container?.stop();
});

beforeEach(async () => {
  for (const rows of Object.values(store)) rows.length = 0;
  await valkey.flushall();
  registration.enabled = true;
  admins.clear();
  Object.assign(serverConfig, {
    password_auth_enabled: true,
    auth_provider_github: { clientId: "github-id" },
    auth_provider_google: { clientId: "google-id" },
    auth_provider_oidc: { name: "Test IdP", issuer, clientId: IDP_CLIENT_ID },
  });
});

const ADA: Identity = {
  sub: "ada-sub",
  email: "ada@example.com",
  email_verified: true,
  name: "Ada",
};

describe("OIDC sign-in", () => {
  it("creates the user on first sign-in and keys the account on the subject", async () => {
    const { response, cookie } = await signInWithOIDC(ADA);

    expect(response.status).toBe(302);
    expect(response.headers.get("location")).not.toContain("error");

    const session = await sessionFor(cookie);

    expect(session?.user.email).toBe(ADA.email);
    expect(store.account).toEqual([
      expect.objectContaining({ providerId: "oidc", accountId: ADA.sub }),
    ]);
  });

  it("signs a returning user in to the same account", async () => {
    const first = await signInWithOIDC(ADA);
    const firstUser = (await sessionFor(first.cookie))?.user.id;
    const second = await signInWithOIDC(ADA);

    expect((await sessionFor(second.cookie))?.user.id).toBe(firstUser);
    expect(store.user).toHaveLength(1);
    expect(store.account).toHaveLength(1);
  });

  it("keeps none of the provider's tokens, also after a later sign-in", async () => {
    await signInWithOIDC(ADA);
    await signInWithOIDC(ADA);

    expect(store.account).toEqual([
      expect.objectContaining({ accessToken: null, refreshToken: null, idToken: null }),
    ]);
  });

  it("sends the callback URL the docs tell administrators to register", async () => {
    const { authorizationUrl } = await signInWithOIDC(ADA);

    expect(authorizationUrl.searchParams.get("redirect_uri")).toBe(CALLBACK);
    expect(idp.tokenRequests.at(-1)?.get("redirect_uri")).toBe(CALLBACK);
  });

  it("refuses an ID token the provider's key did not sign", async () => {
    const { response } = await signInWithOIDC(ADA, { forged: true });

    expect(response.headers.get("location")).toContain("error=unable_to_get_user_info");
    expect(store.user).toHaveLength(0);
  });

  it("sends a new user to the error page while registration is closed", async () => {
    registration.enabled = false;

    const { response } = await signInWithOIDC(ADA);

    expect(response.headers.get("location")).toContain(
      "/auth-error?error=REGISTRATION_IS_CURRENTLY_DISABLED"
    );
    expect(store.user).toHaveLength(0);
  });
});

describe("OIDC sign-in from the app", () => {
  it("hands the app its session cookie on the norish:// return", async () => {
    const { auth } = authModule;
    const start = await auth.handler(
      new Request(`${AUTH_URL}/api/auth/sign-in/social`, {
        method: "POST",
        headers: { "content-type": "application/json", "expo-origin": "norish://" },
        body: JSON.stringify({ provider: "oidc", callbackURL: "norish:///" }),
      })
    );
    const { url } = (await start.json()) as { url: string };
    const callback = idp.authorize(new URL(url), ADA);
    const response = await auth.handler(
      new Request(callback, { headers: { cookie: cookiesFrom(start) } })
    );
    const location = new URL(response.headers.get("location") ?? "");

    expect(location.protocol).toBe("norish:");

    const setCookie = location.searchParams.get("cookie") ?? "";
    const cookie = splitSetCookieHeader(setCookie)
      .map((part) => part.split(";")[0])
      .join("; ");
    const session = await auth.handler(
      new Request(`${AUTH_URL}/api/auth/get-session`, {
        headers: { cookie, "expo-origin": "norish://" },
      })
    );

    expect(((await session.json()) as { user?: { email: string } } | null)?.user?.email).toBe(
      ADA.email
    );
  });
});

describe("account linking", () => {
  it("refuses to link an OIDC sign-in to an existing user with the same verified email", async () => {
    const ctx = await context();
    const { user } = await ctx.internalAdapter.createOAuthUser(
      { email: ADA.email, name: "Ada", emailVerified: true },
      { providerId: "google", accountId: "google-1" }
    );

    const { response } = await signInWithOIDC(ADA);

    expect(response.headers.get("location")).toContain("/auth-error?error=account_not_linked");
    expect((await ctx.internalAdapter.findAccounts(user.id)).map((a) => a.providerId)).toEqual([
      "google",
    ]);
  });
});

describe("adding a sign-in method", () => {
  const HOME_LAN: Identity = { sub: "ada-home", email: "ada@home.lan", name: "Ada" };

  it("lets a password user add OIDC with another email and sign in with it", async () => {
    const { cookie, userId } = await signUpWithPassword();

    const response = await addOIDC(cookie, HOME_LAN);

    expect(response.headers.get("location")).toBe("/settings");
    expect(await providersOf(userId)).toEqual(["credential", "oidc"]);

    const { cookie: oidcCookie } = await signInWithOIDC(HOME_LAN);

    expect((await sessionFor(oidcCookie))?.user.id).toBe(userId);
    expect(store.user).toHaveLength(1);
  });

  it("applies the OIDC admin claim at once", async () => {
    const { cookie, userId } = await signUpWithPassword();

    await addOIDC(cookie, { ...HOME_LAN, groups: ["norish_admin"] });

    expect(admins.has(userId)).toBe(true);
  });

  it("refuses an identity that signs in to another account", async () => {
    await signInWithOIDC(ADA);
    const { cookie, userId } = await signUpWithPassword("someone@norish.test");

    const response = await addOIDC(cookie, ADA);

    expect(response.headers.get("location")).toBe(
      "/settings?error=account_already_linked_to_different_user"
    );
    expect(await providersOf(userId)).toEqual(["credential"]);
  });

  it("refuses a second identity for a provider the user already has", async () => {
    const { cookie, userId } = await signUpWithPassword();

    await addOIDC(cookie, HOME_LAN);
    const response = await addOIDC(cookie, ADA);

    expect(response.headers.get("location")).toBe("/settings?error=unable_to_link_account");
    expect(await providersOf(userId)).toEqual(["credential", "oidc"]);
  });
});

describe("choosing the account to add", () => {
  const startAdd = async (provider: string, cookie: string) => {
    const response = await authModule.auth.handler(
      post("/link-social", { provider, callbackURL: "/settings" }, cookie)
    );

    return new URL(((await response.json()) as { url: string }).url);
  };

  it("asks for a fresh sign-in at a provider that lists no account picker", async () => {
    const { cookie } = await signUpWithPassword();

    expect((await startAdd("oidc", cookie)).searchParams.get("prompt")).toBe("login");

    const { authorizationUrl } = await signInWithOIDC(ADA);

    expect(authorizationUrl.searchParams.get("prompt")).toBeNull();
  });

  it("shows the account picker of a provider that lists one", async () => {
    const { cookie } = await signUpWithPassword();

    idp.promptValues = ["none", "login", "consent", "select_account"];

    try {
      expect((await startAdd("oidc", cookie)).searchParams.get("prompt")).toBe("select_account");
    } finally {
      idp.promptValues = undefined;
    }
  });

  it("shows Google's and GitHub's account pickers when adding", async () => {
    const { cookie } = await signUpWithPassword();

    expect((await startAdd("google", cookie)).searchParams.get("prompt")).toBe("select_account");
    expect((await startAdd("github", cookie)).searchParams.get("prompt")).toBe("select_account");
  });
});

describe("adding a sign-in method twice at once", () => {
  it("keeps one identity per provider when two adds finish", async () => {
    const { cookie, userId } = await signUpWithPassword();
    const start = () =>
      authModule.auth.handler(
        post(
          "/link-social",
          { provider: "oidc", callbackURL: "/settings", errorCallbackURL: "/settings" },
          cookie
        )
      );
    const [first, second] = [await start(), await start()];
    const finish = async (started: Response, identity: Identity) => {
      const { url } = (await started.json()) as { url: string };
      const callback = idp.authorize(new URL(url), identity);

      return authModule.auth.handler(
        new Request(callback, { headers: { cookie: cookiesFrom(started, cookie) } })
      );
    };

    await finish(first, ADA);
    const response = await finish(second, { ...ADA, sub: "ada-other" });

    expect(response.headers.get("location")).toContain("/settings?error=");
    expect(await providersOf(userId)).toEqual(["credential", "oidc"]);
  });
});

describe("removing a sign-in method", () => {
  it("removes one while another offered method remains", async () => {
    const { cookie, userId } = await signUpWithPassword();

    await addOIDC(cookie, ADA);
    const response = await removeMethod(cookie, "oidc");

    expect(response.status).toBe(200);
    expect(await providersOf(userId)).toEqual(["credential"]);
  });

  it("refuses to remove the last method the server offers", async () => {
    const { cookie, userId } = await signUpWithPassword();

    await addOIDC(cookie, ADA);
    serverConfig.auth_provider_oidc = null;

    const response = await removeMethod(cookie, "credential");

    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ code: "LAST_SIGN_IN_METHOD" });
    expect(await providersOf(userId)).toEqual(["credential", "oidc"]);
  });

  it("does not count a password while password sign-in is off", async () => {
    const { cookie, userId } = await signUpWithPassword();

    await addOIDC(cookie, ADA);
    serverConfig.password_auth_enabled = false;

    expect((await removeMethod(cookie, "oidc")).status).toBe(400);
    expect((await removeMethod(cookie, "credential")).status).toBe(200);
    expect(await providersOf(userId)).toEqual(["oidc"]);
  });
});

describe("staying signed in", () => {
  const DAY_MS = 24 * 60 * 60 * 1000;

  /** Sets the stored session back to `daysAgo` since its last renewal. */
  async function age(cookie: string, daysAgo: number) {
    const token = decodeURIComponent(cookie.split("session_token=")[1] ?? "").split(".")[0] ?? "";
    const stored = JSON.parse((await valkey.get(token)) ?? "") as {
      session: { expiresAt: string };
    };

    stored.session.expiresAt = new Date(
      Date.parse(stored.session.expiresAt) - daysAgo * DAY_MS
    ).toISOString();
    await valkey.set(token, JSON.stringify(stored));
  }

  it("renews the browser's cookie for 400 days, also when a page load read the session first", async () => {
    const { cookie } = await signUpWithPassword();
    const { readSessionPrincipal } = await import("@norish/auth/session");

    await age(cookie, 2);
    expect(await readSessionPrincipal(new Headers({ cookie }))).not.toBeNull();

    const response = await authModule.auth.handler(
      new Request(`${AUTH_URL}/api/auth/get-session`, { headers: { cookie } })
    );
    const renewed = response.headers.getSetCookie().find((c) => c.includes("session_token="));

    expect(renewed).toContain(`Max-Age=${400 * 24 * 60 * 60}`);
  });
});

describe("sign-out", () => {
  it("ends the session without sending the user to the provider's logout page", async () => {
    const { cookie } = await signInWithOIDC(ADA);

    const response = await authModule.auth.handler(post("/sign-out", {}, cookie));

    expect(response.status).toBe(200);
    expect(response.headers.get("location")).toBeNull();
    expect(await response.json()).not.toHaveProperty("url");
    expect(await sessionFor(cookie)).toBeNull();
  });
});

describe("ending every stored session, as a re-key does", () => {
  /** The session token a session cookie carries, signature off. */
  const tokenOf = (cookie: string) =>
    decodeURIComponent(/session_token=([^;]+)/.exec(cookie)?.[1] ?? "").split(".")[0] ?? "";

  it("deletes every session and verification value Better Auth stored, and no other key", async () => {
    const ada = await signUpWithPassword();
    const grace = await signUpWithPassword("grace@norish.test");
    const adaAgain = cookiesFrom(
      await authModule.auth.handler(
        post("/sign-in/email", { email: "ada@norish.test", password: "ada-password-1" })
      )
    );
    const lists = [`active-sessions-${ada.userId}`, `active-sessions-${grace.userId}`];

    // Two sign-ins at once rewrite a list from one read, so it can miss a session.
    const adaList = JSON.parse((await valkey.get(lists[0] ?? "")) ?? "[]") as unknown[];

    await valkey.set(lists[0] ?? "", JSON.stringify(adaList.slice(1)));
    // A list with an entry Better Auth would not write is not its list, and stays; the session stops.
    const graceList = JSON.parse((await valkey.get(lists[1] ?? "")) ?? "[]") as unknown[];

    await valkey.set(lists[1] ?? "", JSON.stringify([...graceList, { token: 42 }]));
    // A sign-in left at the provider keeps its state as a verification value.
    await authModule.auth.handler(post("/sign-in/social", { provider: "oidc", callbackURL: "/" }));
    const verifications = (await valkey.keys("verification:*")).sort();

    // What else shares the database, Better Auth's names and look-alikes included.
    await valkey.hset("bull:caldav-sync:1", { data: "{}" });
    await valkey.xadd("bull:caldav-sync:events", "*", "event", "added");
    await valkey.rpush("verification:a-list", "x");
    await valkey.hset("active-sessions-a-hash", { token: "x" });
    for (const [key, value] of Object.entries({
      "norish:pending-recipe-media:r1": "[]",
      "a-session-of-another-key": JSON.stringify({ session: { token: "x", userId: "u" } }),
      "active-sessions-not-a-list": JSON.stringify({ token: "x" }),
      "verification:not-json": "not json",
      "verification:of-another-identifier": JSON.stringify({ identifier: "x", value: "v" }),
    })) {
      await valkey.set(key, value);
    }

    const tokens = [ada.cookie, grace.cookie, adaAgain].map(tokenOf);
    const ended = new Set([...tokens, lists[0], ...verifications]);
    const before = await valkey.keys("*");

    expect([...ended].filter((key) => !before.includes(key))).toEqual([]);
    expect(verifications).toHaveLength(1);
    expect(await deleteSessionsAndVerifications()).toEqual({ sessions: 3, verifications: 1 });

    for (const cookie of [ada.cookie, grace.cookie, adaAgain]) {
      expect(await sessionFor(cookie)).toBeNull();
    }
    expect((await valkey.keys("*")).sort()).toEqual(before.filter((key) => !ended.has(key)).sort());
  });

  it("deletes on every scan page, and keeps the other keys on each", async () => {
    const indexes = Array.from({ length: 1_500 }, (_, index) => index);
    const sessions = indexes.map((index) => `session-token-${index}`);
    const verifications = indexes.map((index) => `verification:state-${index}`);
    const others = indexes.flatMap((index) => [`norish:cache:${index}`, `look-alike-${index}`]);

    await valkey.mset({
      ...Object.fromEntries(
        sessions.map((token) => [token, JSON.stringify({ session: { token, userId: "u" } })])
      ),
      ...Object.fromEntries(
        verifications.map((key) => [
          key,
          JSON.stringify({ identifier: key.slice("verification:".length), value: "{}" }),
        ])
      ),
      ...Object.fromEntries(
        others.map((key) => [key, JSON.stringify({ session: { token: "x", userId: "u" } })])
      ),
    });

    // The pages the sweep reads: pages after the first hold sessions and other keys alike.
    const pages: string[][] = [];
    let cursor = "0";

    do {
      const [next, keys] = await valkey.scan(cursor, "COUNT", 500, "TYPE", "string");

      pages.push(keys);
      cursor = next;
    } while (cursor !== "0");
    const later = pages.slice(1).flat();

    expect(later.filter((key) => sessions.includes(key)).length).toBeGreaterThan(0);
    expect(later.filter((key) => others.includes(key)).length).toBeGreaterThan(0);

    expect(await deleteSessionsAndVerifications()).toEqual({
      sessions: 1_500,
      verifications: 1_500,
    });
    expect((await valkey.keys("*")).sort()).toEqual(others.sort());
  });
});

describe("the secret that signs sessions", () => {
  it("is the Master Key's alone, whatever Better Auth's own variables say", async () => {
    vi.stubEnv("BETTER_AUTH_SECRETS", "1:an-env-secret-that-no-master-key-rotation-changes");
    vi.stubEnv("BETTER_AUTH_SECRET", "another-env-secret-that-no-master-key-rotation-changes");

    try {
      authModule = await importAuth();
      const ctx = await context();

      expect(ctx.secret).toBe(authSecret());
      expect(ctx.secretConfig).toEqual({
        keys: new Map([[1, authSecret()]]),
        currentVersion: 1,
        legacySecret: authSecret(),
      });

      const { cookie } = await signUpWithPassword();

      // A new Master Key signs with a new secret, so a cookie signed before it is no session.
      initMasterKey(randomBytes(32));
      authModule = await importAuth();
      expect(await sessionFor(cookie)).toBeNull();
    } finally {
      vi.stubEnv("BETTER_AUTH_SECRETS", undefined);
      vi.stubEnv("BETTER_AUTH_SECRET", undefined);
      openBase64MasterKey(process.env.MASTER_KEY ?? "");
      authModule = await importAuth();
    }
  });
});

describe("API keys", () => {
  it("signs a request in as the key's owner", async () => {
    const { cookie } = await signInWithOIDC(ADA);
    const userId = (await sessionFor(cookie))?.user.id ?? "";
    const { key } = await authModule.auth.api.createApiKey({ body: { userId, name: "Scripts" } });

    const session = await authModule.auth.api.getSession({
      headers: new Headers({ "x-api-key": key }),
    });

    expect(session?.user.id).toBe(userId);
  });
});

describe("a Demo Instance", () => {
  const ENDPOINTS: [path: string, method: "GET" | "POST"][] = [
    ["/change-password", "POST"],
    ["/revoke-session", "POST"],
    ["/revoke-sessions", "POST"],
    ["/revoke-other-sessions", "POST"],
    ["/update-user", "POST"],
    ["/link-social", "POST"],
    ["/unlink-account", "POST"],
    ["/api-key/create", "POST"],
    ["/api-key/update", "POST"],
    ["/api-key/delete", "POST"],
    ["/api-key/get", "GET"],
    ["/api-key/list", "GET"],
  ];
  let ip = 0;
  const call = (path: string, method: string, cookie: string, keyId = "none") =>
    authModule.auth.handler(
      method === "GET"
        ? new Request(`${AUTH_URL}/api/auth${path}?id=${keyId}`, {
            headers: { cookie, origin: AUTH_URL, "x-forwarded-for": `198.51.100.${++ip % 250}` },
          })
        : post(path, {}, cookie, `198.51.100.${++ip % 250}`)
    );
  const refused = async (response: Response) =>
    response.status === 403 && ((await response.json()) as { code?: string }).code === DEMO_REFUSAL;
  // An exempt call reaches a real endpoint: not refused, and not a 404 from a mistyped path.
  const serves = async (
    path: string,
    method: string,
    { cookie, userId }: Awaited<ReturnType<typeof signUpWithPassword>>
  ) => {
    const { id } = await authModule.auth.api.createApiKey({ body: { userId, name: "Scripts" } });
    const response = await call(path, method, cookie, id);

    expect(response.status).not.toBe(404);
    expect(await refused(response)).toBe(false);
  };

  // The modules `importAuth` loaded, not this file's: it resets the registry.
  const demo = async (on: boolean) => {
    (await import("@norish/config/env-config-server")).SERVER_CONFIG.DEMO_MODE = on;
  };

  afterEach(() => demo(false));

  it.each(ENDPOINTS)(
    "refuses %s to a member, and serves it without the flag",
    async (path, method) => {
      const member = await signUpWithPassword();

      await demo(true);
      expect(await refused(await call(path, method, member.cookie))).toBe(true);
      await demo(false);
      await serves(path, method, member);
    }
  );

  it.each(ENDPOINTS)("serves %s to an admin", async (path, method) => {
    const { countUsers } = await import("@norish/db/repositories/users");

    vi.mocked(countUsers).mockResolvedValueOnce(0);
    const admin = await signUpWithPassword();

    await demo(true);
    await serves(path, method, admin);
  });

  it("refuses a refused endpoint to a member's API key without a session", async () => {
    const { userId } = await signUpWithPassword();
    const { key } = await authModule.auth.api.createApiKey({ body: { userId, name: "Scripts" } });
    const request = post("/update-user", { name: "Renamed" }, "", `198.51.100.${++ip % 250}`);

    request.headers.set("x-api-key", key);
    await demo(true);
    expect(await refused(await authModule.auth.handler(request))).toBe(true);
  });

  it("still serves the server's own API key calls", async () => {
    const { userId } = await signUpWithPassword();

    await demo(true);
    const { key } = await authModule.auth.api.createApiKey({ body: { userId, name: "Scripts" } });

    expect(key).toEqual(expect.any(String));
  });

  it("renames an admin, and a member without the flag", async () => {
    const { countUsers } = await import("@norish/db/repositories/users");
    const rename = async (cookie: string, name: string) => {
      const response = await authModule.auth.handler(
        post("/update-user", { name }, cookie, `198.51.100.${++ip % 250}`)
      );

      expect(response.status).toBe(200);
      expect((await sessionFor(cookie))?.user.name).toBe(name);
    };

    vi.mocked(countUsers).mockResolvedValueOnce(0);
    const admin = await signUpWithPassword();
    const member = await signUpWithPassword("grace@norish.test");

    await demo(true);
    await rename(admin.cookie, "Renamed admin");
    await demo(false);
    await rename(member.cookie, "Renamed member");
  });

  it("still signs a member out", async () => {
    const { cookie } = await signUpWithPassword();

    await demo(true);
    expect((await authModule.auth.handler(post("/sign-out", {}, cookie))).status).toBe(200);
    expect(await sessionFor(cookie)).toBeNull();
  });
});

describe("account deletion", () => {
  it("ends every session of the deleted user at once", async () => {
    const first = await signInWithOIDC(ADA);
    const second = await signInWithOIDC(ADA);
    const userId = (await sessionFor(first.cookie))?.user.id ?? "";
    const { deleteUserAccount } = await import("@norish/auth/account-deletion");

    await deleteUserAccount(userId, async () => undefined);

    expect(await sessionFor(first.cookie)).toBeNull();
    expect(await sessionFor(second.cookie)).toBeNull();
  });
});

describe("sign-in from the app", () => {
  // The Expo client sends no Origin, only its scheme in `expo-origin`.
  const signInFromApp = (expoOrigin: string) =>
    authModule.auth.handler(
      new Request(`${AUTH_URL}/api/auth/sign-in/email`, {
        method: "POST",
        headers: { "content-type": "application/json", "expo-origin": expoOrigin },
        body: JSON.stringify({ email: "ada@norish.test", password: "ada-password-1" }),
      })
    );

  const expectRefused = async (response: Response) => {
    expect(response.status).toBe(403);
    expect(await response.json()).toMatchObject({ code: "INVALID_ORIGIN" });
  };

  beforeEach(async () => {
    await signUpWithPassword();
  });

  it("accepts a sign-in from the Norish app", async () => {
    const response = await signInFromApp("norish://");

    expect(response.status).toBe(200);
    expect(await sessionFor(cookiesFrom(response))).not.toBeNull();
  });

  it.each(["evil://", "norish-evil://"])(
    "refuses a sign-in from another app's %s",
    async (origin) => {
      await expectRefused(await signInFromApp(origin));
    }
  );

  // A provider sign-in from the app returns to its callbackURL with the session cookie on it.
  const startProviderSignInFromApp = (callbackURL: string) =>
    authModule.auth.handler(
      new Request(`${AUTH_URL}/api/auth/sign-in/social`, {
        method: "POST",
        headers: { "content-type": "application/json", "expo-origin": "norish://" },
        body: JSON.stringify({ provider: "oidc", callbackURL }),
      })
    );

  it("returns a provider sign-in to the app with its session", async () => {
    const start = await startProviderSignInFromApp("norish://auth/callback");
    const { url } = (await start.json()) as { url: string };
    const response = await authModule.auth.handler(
      new Request(idp.authorize(new URL(url), ADA), { headers: { cookie: cookiesFrom(start) } })
    );
    const location = new URL(response.headers.get("location") ?? "");

    expect(`${location.protocol}//${location.host}${location.pathname}`).toBe(
      "norish://auth/callback"
    );
    // The app gets the raw Set-Cookie header and keeps each cookie's name=value.
    const appCookie = splitSetCookieHeader(location.searchParams.get("cookie") ?? "")
      .map((cookie) => cookie.split(";")[0])
      .join("; ");

    expect(await sessionFor(appCookie)).not.toBeNull();
  });

  it("refuses a provider sign-in that would return to another app", async () => {
    const response = await startProviderSignInFromApp("evil://auth/callback");

    expect(response.status).toBe(403);
  });

  it("refuses a sign-in from Expo Go outside development", async () => {
    await expectRefused(await signInFromApp("exp://"));
  });

  it("accepts a sign-in from Expo Go on a development server", async () => {
    vi.stubEnv("NODE_ENV", "development");

    try {
      authModule = await importAuth();
      expect((await signInFromApp("exp://192.168.1.20:8081")).status).toBe(200);
    } finally {
      vi.stubEnv("NODE_ENV", "production");
      authModule = await importAuth();
    }
  });
});

describe("rate limiting", () => {
  it("answers the fourth sign-in attempt within ten seconds with 429", async () => {
    const attempt = () =>
      authModule.auth.handler(post("/sign-in/email", { email: ADA.email, password: "wrong-pass" }));
    const statuses = [];

    for (let i = 0; i < 4; i++) statuses.push((await attempt()).status);

    expect(statuses.slice(0, 3)).not.toContain(429);
    expect(statuses[3]).toBe(429);
  });

  it("limits each visitor on their own behind two trusted proxies", async () => {
    // A second proxy appends the first one's address, so the header holds two hops.
    const attempt = (visitor: string) =>
      authModule.auth.handler(
        post(
          "/sign-in/email",
          { email: ADA.email, password: "wrong-pass" },
          "",
          `${visitor}, 10.0.0.2`
        )
      );

    for (let i = 0; i < 3; i++) await attempt("198.51.100.1");

    expect((await attempt("198.51.100.1")).status).toBe(429);
    expect((await attempt("198.51.100.2")).status).not.toBe(429);
  });
});

describe("an identity provider that is down when Norish starts", () => {
  it("turns OIDC sign-in on once the provider can be reached again", async () => {
    const port = Number(new URL(issuer).port);

    await idp.stop();

    try {
      authModule = await importAuth();

      // Held the way the auth route holds it.
      const handler = authModule.auth.handler;
      const startSignIn = () =>
        handler(post("/sign-in/social", { provider: "oidc", callbackURL: "/" }));

      expect((await startSignIn()).status).toBe(404);

      // Better Auth asks a provider it skipped at startup again on the next sign-in with it.
      await idp.start(port);
      expect((await startSignIn()).status).toBe(200);
    } finally {
      if (!idp.listening) await idp.start(port);
    }
  });

  it("keeps answering session checks while a provider that never responds is retried", async () => {
    const port = Number(new URL(issuer).port);

    await idp.stop();
    vi.useFakeTimers({ toFake: ["Date"] });

    try {
      authModule = await importAuth();
      expect(
        (
          await authModule.auth.handler(
            post("/sign-in/social", { provider: "oidc", callbackURL: "/" })
          )
        ).status
      ).toBe(404);

      idp.hanging = true;
      await idp.start(port);
      vi.setSystemTime(Date.now() + 30_000);

      // The replacement's discovery request never gets an answer.
      await expect(authModule.auth.api.getSession({ headers: new Headers() })).resolves.toBeNull();
    } finally {
      vi.useRealTimers();
      idp.hanging = false;
      if (!idp.listening) await idp.start(port);
    }
  });
});
