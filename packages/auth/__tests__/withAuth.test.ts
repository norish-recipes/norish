// @vitest-environment node
/**
 * The API auth wrappers in withAuth.ts: which sentinel messages reach the
 * client, and that an internal error's text never does.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

import { requireServerAdmin, withServerAdminApiAuth, withUserApiAuth } from "../src/withAuth";

const { getVerifiedSession, authLogger } = vi.hoisted(() => ({
  getVerifiedSession: vi.fn(),
  authLogger: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() },
}));

vi.mock("next/headers", () => ({ headers: vi.fn(async () => new Headers()) }));
vi.mock("../src/session", () => ({ getVerifiedSession }));
vi.mock("@norish/shared-server/logger", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@norish/shared-server/logger")>();

  return { ...actual, authLogger };
});

const adminIdentity = {
  id: "user-1",
  email: "admin@example.com",
  name: "Admin",
  image: null,
  version: 1,
  isServerAdmin: true,
};

const memberIdentity = { ...adminIdentity, id: "user-2", isServerAdmin: false };

const routeCtx = { params: Promise.resolve({}) };
const request = () => new Request("http://localhost/api/test");

beforeEach(() => {
  vi.clearAllMocks();
});

describe("requireServerAdmin", () => {
  it("refuses an unauthenticated caller with UNAUTHORIZED", async () => {
    getVerifiedSession.mockResolvedValue(null);

    await expect(requireServerAdmin()).rejects.toThrow("UNAUTHORIZED");
  });

  it("refuses an authenticated non-admin with FORBIDDEN, not UNAUTHORIZED", async () => {
    getVerifiedSession.mockResolvedValue(memberIdentity);

    await expect(requireServerAdmin()).rejects.toThrow("FORBIDDEN");
  });

  it("accepts a server admin", async () => {
    getVerifiedSession.mockResolvedValue(adminIdentity);

    await expect(requireServerAdmin()).resolves.toMatchObject({ id: "user-1" });
  });
});

describe("the API wrappers' error responses", () => {
  it("answers an authenticated non-admin 403 with the FORBIDDEN sentinel", async () => {
    getVerifiedSession.mockResolvedValue(memberIdentity);

    const handler = withServerAdminApiAuth(async () => new Response("ok"));
    const res = await handler(request(), routeCtx);

    expect(res.status).toBe(403);
    await expect(res.json()).resolves.toEqual({
      ok: false,
      error: { message: "FORBIDDEN" },
    });
  });

  it("answers an unauthenticated caller 401 with the UNAUTHORIZED sentinel", async () => {
    getVerifiedSession.mockResolvedValue(null);

    const handler = withUserApiAuth(async () => new Response("ok"));
    const res = await handler(request(), routeCtx);

    expect(res.status).toBe(401);
    await expect(res.json()).resolves.toEqual({
      ok: false,
      error: { message: "UNAUTHORIZED" },
    });
  });

  it("does not echo an internal error's text on a 500, and logs it server-side", async () => {
    getVerifiedSession.mockResolvedValue(adminIdentity);

    const handler = withServerAdminApiAuth(async () => {
      throw new Error('password authentication failed for user "norish"');
    });
    const res = await handler(request(), routeCtx);

    expect(res.status).toBe(500);
    const body = await res.json();
    expect(body).toEqual({ ok: false, error: { message: "Internal Server Error" } });
    expect(JSON.stringify(body)).not.toContain("password authentication");
    expect(authLogger.error).toHaveBeenCalled();
  });
});
