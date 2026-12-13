// @vitest-environment node
/** The reader's time zone as a request's context reads it, from a browser's or the app's Cookie. */
import { IncomingMessage } from "node:http";
import { Socket } from "node:net";
import { describe, expect, it, vi } from "vitest";

import { dateKey } from "@norish/shared/lib/helpers";
import { dateInTimeZone } from "@norish/shared/lib/reader-today";

vi.mock("@norish/auth/session", () => ({ readSessionPrincipal: async () => null }));
vi.mock("@norish/db", () => ({ getHouseholdForUser: vi.fn() }));

const { createHttpContextFromHeaders, createWsContext } = await import("../src/context");

const SESSION = "better-auth.session_token=one";

async function zonesOf(cookie?: string) {
  const http = await createHttpContextFromHeaders(new Headers(cookie ? { cookie } : {}), null);
  const req = new IncomingMessage(new Socket());

  req.headers.cookie = cookie;
  const ws = await createWsContext({ req });

  return [http.readerTimeZone, ws.readerTimeZone];
}

describe("the context's reader time zone", () => {
  it("is the one the mobile app sends behind its session, over HTTP and the WebSocket", async () => {
    expect(await zonesOf(`${SESSION}; norish-tz=Pacific/Auckland`)).toEqual([
      "Pacific/Auckland",
      "Pacific/Auckland",
    ]);
  });

  it.each([undefined, SESSION, `${SESSION}; norish-tz=Not/AZone`, "norish-tz=%E0%A4%A"])(
    "leaves the server's date for %s",
    async (cookie) => {
      const now = new Date("2026-10-16T22:30:00Z");
      const zones = await zonesOf(cookie);

      expect(zones).toEqual([undefined, undefined]);
      expect(dateInTimeZone(now, zones[0])).toBe(dateKey(now));
    }
  );
});
