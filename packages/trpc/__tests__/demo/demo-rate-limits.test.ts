// @vitest-environment node
/** A Demo Instance's per-IP mutation windows, through the real app router and a real Valkey. */
import type Valkey from "ioredis";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { SERVER_CONFIG } from "@norish/config/env-config-server";
import { DEMO_RATE_LIMITED } from "@norish/shared/contracts/demo";

import { startServer, VALKEY_IMAGE } from "../../../shared-server/__tests__/helpers/valkey";
import { createMockHousehold, createMockUser } from "../recipes/test-utils";

const client = vi.hoisted(() => ({ calls: 0 }));

vi.mock("@norish/shared-server/valkey/client", async (importOriginal) => {
  const original = await importOriginal<typeof import("@norish/shared-server/valkey/client")>();

  return {
    ...original,
    getPublisherClient: () => {
      client.calls += 1;

      return original.getPublisherClient();
    },
  };
});
vi.mock("@norish/shared-server/cache/household", () => ({
  getCachedHouseholdForUser: vi.fn().mockResolvedValue(null),
}));
vi.mock("@norish/db/repositories/api-logs", () => ({ insertApiLog: async () => {} }));
vi.mock("@norish/auth/session", () => ({ readSessionPrincipal: async () => null }));

const { appRouter } = await import("../../src/router");
const { openApiRouter } = await import("../../src/openapi");
const { createCallerFactory } = await import("../../src/trpc");
const { createHttpContextFromHeaders, createWsContext } = await import("../../src/context");
const { PEER_ADDRESS_HEADER } = await import("@norish/auth/client-ip");
const { closeValkeyConnections, getPublisherClient } =
  await import("@norish/shared-server/valkey/client");

const PROXY = "10.0.0.1";

// The pin: each of these draws from the 20-an-hour window; the REST names are undotted.
const IMPORTS = [
  "recipes.importFromUrl",
  "recipes.importFromPaste",
  "recipes.importFromImages",
  "archive.importArchive",
  "recipes.uploadImage",
  "recipes.uploadGalleryImage",
  "recipes.uploadStepImage",
  "cookbooks.uploadImage",
  "ingredients.uploadIcon",
  "recipeImportUrl",
  "recipeImportPaste",
];

type Call = (input?: unknown) => Promise<unknown>;

/** The request's IP as the context resolves it from a socket peer and a forwarded header. */
async function ipOf(peer: string, forwardedFor?: string) {
  const headers = new Headers({ [PEER_ADDRESS_HEADER]: peer });

  if (forwardedFor) headers.set("x-forwarded-for", forwardedFor);

  return (await createHttpContextFromHeaders(headers, null)).clientIp ?? null;
}

/** The IP a WebSocket's context resolves from its upgrade request's socket peer and headers. */
async function wsIpOf(peer: string, forwardedFor?: string) {
  const req = {
    headers: forwardedFor ? { "x-forwarded-for": forwardedFor } : {},
    socket: { remoteAddress: peer },
  };

  return (await createWsContext({ req, res: {}, info: {} } as never)).clientIp ?? null;
}

function procedureAt(path: string, clientIp: string | null, isServerAdmin = false): Call {
  const caller = createCallerFactory(path.includes(".") ? appRouter : openApiRouter)({
    user: createMockUser({ isServerAdmin }),
    household: createMockHousehold(),
    connectionId: null,
    operationId: null,
    writeHousehold: null,
    clientIp,
  });

  return path
    .split(".")
    .reduce<unknown>((node, key) => Reflect.get(node as object, key), caller) as Call;
}

/** Each call's error code; no input, so a call the limit lets through stops at input parsing. */
async function codes(path: string, clientIp: string | null, count: number, isServerAdmin = false) {
  const call = procedureAt(path, clientIp, isServerAdmin);
  const seen: string[] = [];

  for (let i = 0; i < count; i++) {
    const error = await call().catch((caught: { code: string; cause?: { refusal?: string } }) =>
      caught.cause?.refusal === DEMO_RATE_LIMITED ? "LIMITED" : caught.code
    );

    seen.push(typeof error === "string" ? error : "OK");
  }

  return seen;
}

const last = (seen: string[]) => seen.at(-1);

describe("a Demo Instance's rate limits", () => {
  let server: Awaited<ReturnType<typeof startServer>>;
  let valkey: Valkey;

  beforeAll(async () => {
    server = await startServer(VALKEY_IMAGE);
    SERVER_CONFIG.VALKEY_URL = server.url;
    valkey = await getPublisherClient();
  }, 60_000);

  afterAll(async () => {
    await closeValkeyConnections();
    await server?.stop();
  });

  beforeEach(async () => {
    await valkey.flushall();
    client.calls = 0;
    SERVER_CONFIG.DEMO_MODE = true;
    SERVER_CONFIG.TRUSTED_PROXIES = [PROXY];
  });

  afterEach(() => {
    SERVER_CONFIG.DEMO_MODE = false;
    SERVER_CONFIG.TRUSTED_PROXIES = [];
  });

  it("refuses the 21st import from one IP while another IP still imports", async () => {
    const one = await ipOf(PROXY, "1.1.1.1");
    const imports = [
      "recipes.importFromUrl",
      "recipes.importFromPaste",
      "recipes.importFromImages",
      "archive.importArchive",
      "recipes.uploadImage",
    ];

    for (const path of imports) expect(await codes(path, one, 4)).not.toContain("LIMITED");
    expect(await codes("recipes.uploadStepImage", one, 1)).toEqual(["LIMITED"]);
    expect(await codes("ingredients.uploadIcon", await ipOf(PROXY, "2.2.2.2"), 1)).toEqual([
      "BAD_REQUEST",
    ]);
  });

  it.each(IMPORTS)("counts %s in the imports window", async (path) => {
    const ip = await ipOf("14.14.14.14");
    const filler = path === "recipes.uploadImage" ? "cookbooks.uploadImage" : "recipes.uploadImage";

    await codes(filler, ip, 20);
    expect(await codes(path, ip, 1)).toEqual(["LIMITED"]);
  });

  it("counts a mutation off the list in the other window", async () => {
    const ip = await ipOf("15.15.15.15");

    await codes("groceries.toggle", ip, 300);
    expect(await codes("recipes.uploadImage", ip, 1)).toEqual(["BAD_REQUEST"]);
    expect(await codes("recipes.deleteImage", ip, 1)).toEqual(["LIMITED"]);
  });

  it("counts imports apart from every other mutation", async () => {
    const ip = await ipOf("3.3.3.3");

    await codes("cookbooks.uploadImage", ip, 20);
    expect(await codes("groceries.toggle", ip, 1)).toEqual(["BAD_REQUEST"]);
    expect(await codes("recipes.uploadGalleryImage", ip, 1)).toEqual(["LIMITED"]);
  });

  it("refuses the 301st grocery tick, as TOO_MANY_REQUESTS", async () => {
    const ip = await ipOf("4.4.4.4");
    const seen = await codes("groceries.toggle", ip, 300);

    expect(seen.every((code) => code === "BAD_REQUEST")).toBe(true);

    const error = await procedureAt("groceries.toggle", ip)().catch((caught: unknown) => caught);

    expect(error).toMatchObject({ code: "TOO_MANY_REQUESTS" });
  });

  it("lets queries through, uncounted, past the limit", async () => {
    const ip = await ipOf("5.5.5.5");

    await codes("groceries.toggle", ip, 301);
    const before = client.calls;

    expect(await codes("recipes.get", ip, 3)).toEqual([
      "BAD_REQUEST",
      "BAD_REQUEST",
      "BAD_REQUEST",
    ]);
    expect(client.calls).toBe(before);
  });

  it("gives two clients behind the trusted proxy separate budgets", async () => {
    await codes("groceries.toggle", await ipOf(PROXY, "6.6.6.6"), 301);

    expect(last(await codes("groceries.toggle", await ipOf(PROXY, "6.6.6.6"), 1))).toBe("LIMITED");
    expect(last(await codes("groceries.toggle", await ipOf(PROXY, "7.7.7.7"), 1))).toBe(
      "BAD_REQUEST"
    );
  });

  it("counts a write over the WebSocket in the same window as HTTP from that address", async () => {
    await codes("groceries.toggle", await ipOf(PROXY, "13.13.13.13"), 300);

    expect(await wsIpOf(PROXY, "13.13.13.13")).toBe("13.13.13.13");
    expect(await codes("groceries.toggle", await wsIpOf(PROXY, "13.13.13.13"), 1)).toEqual([
      "LIMITED",
    ]);
  });

  it("ignores a forwarded header an untrusted peer sends", async () => {
    await codes("groceries.toggle", await ipOf("8.8.8.8"), 300);

    expect(await ipOf("8.8.8.8", "9.9.9.9")).toBe("8.8.8.8");
    expect(await codes("groceries.toggle", await ipOf("8.8.8.8", "9.9.9.9"), 1)).toEqual([
      "LIMITED",
    ]);
  });

  it("takes a WebSocket's peer from its socket, not from a peer or forwarded header it sent", async () => {
    const req = {
      headers: { [PEER_ADDRESS_HEADER]: PROXY, "x-forwarded-for": "9.9.9.9" },
      socket: { remoteAddress: "8.8.8.8" },
    };

    expect((await createWsContext({ req, res: {}, info: {} } as never)).clientIp).toBe("8.8.8.8");
  });

  it("trusts no forwarded header without TRUSTED_PROXIES", async () => {
    SERVER_CONFIG.TRUSTED_PROXIES = [];

    expect(await ipOf("::ffff:8.8.4.4", "9.9.9.9")).toBe("8.8.4.4");
  });

  it("counts no action the demo refuses", async () => {
    const ip = await ipOf("10.10.10.10");

    expect(new Set(await codes("recipes.uploadGalleryVideo", ip, 21))).toEqual(
      new Set(["FORBIDDEN"])
    );
    // Neither window holds a count.
    expect(await valkey.dbsize()).toBe(0);
    expect(await codes("recipes.uploadImage", ip, 1)).toEqual(["BAD_REQUEST"]);
  });

  it("does not limit an admin", async () => {
    const ip = await ipOf("11.11.11.11");

    expect(await codes("groceries.toggle", ip, 301, true)).not.toContain("LIMITED");
  });

  it("counts nothing, and calls no Valkey, without the flag", async () => {
    SERVER_CONFIG.DEMO_MODE = false;

    expect(await codes("recipes.importFromUrl", await ipOf("12.12.12.12"), 21)).not.toContain(
      "LIMITED"
    );
    expect(client.calls).toBe(0);
    expect(await valkey.dbsize()).toBe(0);
  });
});
