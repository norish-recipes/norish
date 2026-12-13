// @vitest-environment jsdom
/**
 * Mobile's tRPC client: a 401 or a socket closed with 4401 (a Master Key rotation) runs Session
 * Expiry, and every request and socket carries the device's time zone.
 */
import type { TRPCLink } from "@trpc/client";
import type { ReactNode } from "react";
import { renderHook, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { AppRouter } from "@norish/trpc/client";
import { PlatformProvider } from "@norish/shared-react/platform";
import { createTestQueryClient, fakePlatformAdapter } from "@norish/shared-react/platform/testing";
import { useSessionExpiry } from "@norish/shared-react/reader";
import { useTRPCClient } from "@norish/shared-react/trpc";

// The realtime client's close handler, so a test closes the socket as the server does.
const socketCloses = vi.hoisted(() => [] as ((cause: unknown) => void)[]);
const socketClasses = vi.hoisted(() => [] as (typeof WebSocket)[]);
const session = vi.hoisted(() => ({ headers: {} as { Cookie?: string } }));

vi.mock("@trpc/client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@trpc/client")>()),
  createWSClient: (options: { onClose: (cause: unknown) => void; WebSocket: typeof WebSocket }) => {
    socketCloses.push(options.onClose);
    socketClasses.push(options.WebSocket);

    return { close: async () => undefined };
  },
}));
vi.mock("@/lib/auth/auth-headers", () => ({ authHeaders: () => session.headers }));
vi.mock("@/lib/network/server-address", () => ({ getServerAddress: () => "https://norish.test" }));

const { TrpcProvider } = await import("@/lib/trpc/trpc-provider");

const USER = {
  id: "reader-1",
  email: "reader@norish.test",
  name: "Reader",
  image: null,
  version: 1,
};
const passThrough: TRPCLink<AppRouter> =
  () =>
  ({ op, next }) =>
    next(op);

function SessionExpiry() {
  useSessionExpiry();

  return null;
}

/** Signed in, with Session Expiry mounted as AuthProviders mounts it. */
function signedIn() {
  const platform = fakePlatformAdapter("phone", USER);
  const queryClient = createTestQueryClient();
  const wrapper = ({ children }: { children: ReactNode }) => (
    <PlatformProvider adapter={platform}>
      <TrpcProvider
        baseUrl="https://norish.test"
        getQueryClient={() => queryClient}
        mutationLink={passThrough}
      >
        <SessionExpiry />
        {children}
      </TrpcProvider>
    </PlatformProvider>
  );

  return { platform, ...renderHook(() => useTRPCClient(), { wrapper }) };
}

/** Left for sign-in as a Session Expiry, with no error or toast on the way. */
async function expectSignInShowingNothing(platform: ReturnType<typeof fakePlatformAdapter>) {
  await waitFor(() => expect(platform.leave).toHaveBeenCalledWith("expiry"));
  expect(platform.leave).toHaveBeenCalledOnce();
  expect(platform.showError).not.toHaveBeenCalled();
  expect(platform.toast.show).not.toHaveBeenCalled();
}

afterEach(() => {
  session.headers = {};
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("the device's time zone", () => {
  function deviceIn(timeZone: string) {
    const options = Intl.DateTimeFormat().resolvedOptions();

    vi.spyOn(Intl.DateTimeFormat.prototype, "resolvedOptions").mockReturnValue({
      ...options,
      timeZone,
    });
  }

  it("goes behind the session on every request, following the device", async () => {
    const sent = vi.fn(async (_url: unknown, _init?: RequestInit) =>
      Response.json([{ result: { data: { json: null } } }])
    );

    vi.stubGlobal("fetch", sent);
    session.headers = { Cookie: "session=1" };
    const { result } = signedIn();

    for (const zone of ["Pacific/Auckland", "Europe/Amsterdam"]) {
      deviceIn(zone);
      await result.current.user.get.query();
      expect(new Headers(sent.mock.lastCall?.[1]?.headers).get("cookie")).toBe(
        `session=1; norish-tz=${zone}`
      );
    }
  });

  it("goes on the WebSocket's upgrade, with or without a session", () => {
    const opened: unknown[] = [];

    vi.stubGlobal(
      "WebSocket",
      class {
        constructor(_url: string, _protocols: unknown, options: unknown) {
          opened.push(options);
        }
      }
    );
    signedIn();
    const Socket = socketClasses.at(-1)!;

    deviceIn("Pacific/Auckland");
    new Socket("wss://norish.test/trpc");
    session.headers = { Cookie: "session=1" };
    new Socket("wss://norish.test/trpc");

    expect(opened).toEqual([
      { headers: { Cookie: "norish-tz=Pacific/Auckland" } },
      { headers: { Cookie: "session=1; norish-tz=Pacific/Auckland" } },
    ]);
  });
});

describe("a session a Master Key rotation ended", () => {
  it("leaves for sign-in when a request is answered 401", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        Response.json(
          [
            {
              error: {
                json: {
                  message: "UNAUTHORIZED",
                  code: -32001,
                  data: { code: "UNAUTHORIZED", httpStatus: 401 },
                },
              },
            },
          ],
          { status: 401 }
        )
      )
    );
    const { platform, result } = signedIn();

    await expect(result.current.user.get.query()).rejects.toThrow("UNAUTHORIZED");
    await expectSignInShowingNothing(platform);
  });

  it("leaves for sign-in when the server closes the realtime socket with 4401", async () => {
    const { platform } = signedIn();

    socketCloses.at(-1)?.({ code: 4401 });
    await expectSignInShowingNothing(platform);
  });
});
