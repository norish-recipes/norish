// @vitest-environment node
import fsSync from "node:fs";
import fs from "node:fs/promises";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { SiteAuthTokenDecryptedDto } from "@norish/shared/contracts/dto/site-auth-tokens";
import { buildAuthArgs } from "@norish/api/video/yt-dlp";

vi.mock("@norish/shared-server/logger", () => ({
  createLogger: () => ({ info: vi.fn(), debug: vi.fn(), warn: vi.fn(), error: vi.fn() }),
  videoLogger: { info: vi.fn(), debug: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));
vi.mock("@norish/shared-server/config/server-config-loader", () => ({
  getVideoConfig: vi.fn().mockReturnValue({ ytDlpVersion: "latest" }),
}));

function makeToken(overrides: Partial<SiteAuthTokenDecryptedDto>): SiteAuthTokenDecryptedDto {
  return {
    id: "test-id",
    userId: "test-user",
    domain: "example.com",
    name: "Authorization",
    value: "Bearer token123",
    type: "header",
    createdAt: new Date(),
    updatedAt: new Date(),
    ...overrides,
  };
}

describe("buildAuthArgs", () => {
  const cookieFilePaths: string[] = [];

  afterEach(async () => {
    for (const p of cookieFilePaths) {
      await fs.unlink(p).catch(() => {});
    }
    cookieFilePaths.length = 0;
  });

  it("should produce --add-header args for a header token", async () => {
    const tokens = [makeToken({ name: "Authorization", value: "Bearer abc123", type: "header" })];
    const { args, cleanup } = await buildAuthArgs(tokens, "https://example.com/video");

    expect(args).toEqual(["--add-header", "Authorization: Bearer abc123"]);
    await cleanup();
  });

  it("should produce multiple --add-header pairs for multiple header tokens", async () => {
    const tokens = [
      makeToken({ id: "t1", name: "Authorization", value: "Bearer abc", type: "header" }),
      makeToken({ id: "t2", name: "X-Custom", value: "custom-value", type: "header" }),
    ];
    const { args, cleanup } = await buildAuthArgs(tokens, "https://example.com/video");

    expect(args).toEqual([
      "--add-header",
      "Authorization: Bearer abc",
      "--add-header",
      "X-Custom: custom-value",
    ]);
    await cleanup();
  });

  it("should write a cookie file and produce --cookies args for cookie tokens", async () => {
    const tokens = [makeToken({ name: "session_id", value: "sess123", type: "cookie" })];
    const { args, cleanup } = await buildAuthArgs(tokens, "https://example.com/video");

    expect(args.length).toBe(2);
    expect(args[0]).toBe("--cookies");
    const cookiePath = args[1];

    expect(fsSync.existsSync(cookiePath)).toBe(true);

    cookieFilePaths.push(cookiePath);
    await cleanup();
  });

  it("should write valid Netscape cookie format", async () => {
    const tokens = [
      makeToken({ id: "c1", name: "session_id", value: "sess123", type: "cookie" }),
      makeToken({ id: "c2", name: "auth_tok", value: "authval", type: "cookie" }),
    ];
    const { args, cleanup } = await buildAuthArgs(tokens, "https://www.example.com/video");

    const cookiePath = args[1];
    const content = await fs.readFile(cookiePath, "utf-8");
    const lines = content.split("\n");

    expect(lines[0]).toBe("# Netscape HTTP Cookie File");
    expect(lines[1]).toBe("# https://curl.se/docs/http-cookies.html");
    expect(lines[2]).toBe("");
    expect(lines[3]).toBe(".example.com\tTRUE\t/\tTRUE\t0\tsession_id\tsess123");
    expect(lines[4]).toBe(".example.com\tTRUE\t/\tTRUE\t0\tauth_tok\tauthval");

    cookieFilePaths.push(cookiePath);
    await cleanup();
  });

  it("should normalize instagram cookie domain with leading dot", async () => {
    const tokens = [
      makeToken({ domain: "instagram.com", name: "sessionid", value: "abc", type: "cookie" }),
    ];
    const { args, cleanup } = await buildAuthArgs(tokens, "https://www.instagram.com/p/abc123");

    const cookiePath = args[1];
    const content = await fs.readFile(cookiePath, "utf-8");
    const lines = content.split("\n");

    expect(lines[3]).toBe(".instagram.com\tTRUE\t/\tTRUE\t0\tsessionid\tabc");

    cookieFilePaths.push(cookiePath);
    await cleanup();
  });

  it("puts each cookie of a Cookie header in the cookie file, for the token's own domain", async () => {
    const tokens = [
      makeToken({ domain: "youtube.com", name: "Cookie", value: "LOGIN_INFO=a:b==; SAPISID=c" }),
    ];
    const { args, cleanup } = await buildAuthArgs(tokens, "https://youtu.be/abc123");

    expect(args).toEqual(["--cookies", expect.any(String)]);
    cookieFilePaths.push(args[1]);

    const lines = (await fs.readFile(args[1], "utf-8")).split("\n");

    expect(lines.slice(3)).toEqual([
      ".youtube.com\tTRUE\t/\tTRUE\t0\tLOGIN_INFO\ta:b==",
      ".youtube.com\tTRUE\t/\tTRUE\t0\tSAPISID\tc",
    ]);
    await cleanup();
  });

  it("should remove the cookie file on cleanup", async () => {
    const tokens = [makeToken({ name: "session_id", value: "sess123", type: "cookie" })];
    const { args, cleanup } = await buildAuthArgs(tokens, "https://example.com/video");

    const cookiePath = args[1];

    expect(fsSync.existsSync(cookiePath)).toBe(true);

    await cleanup();
    expect(fsSync.existsSync(cookiePath)).toBe(false);
  });

  it("should produce both header and cookie args for mixed tokens", async () => {
    const tokens = [
      makeToken({ id: "h1", name: "Authorization", value: "Bearer abc", type: "header" }),
      makeToken({ id: "c1", name: "session_id", value: "sess123", type: "cookie" }),
    ];
    const { args, cleanup } = await buildAuthArgs(tokens, "https://example.com/video");

    expect(args[0]).toBe("--add-header");
    expect(args[1]).toBe("Authorization: Bearer abc");
    expect(args[2]).toBe("--cookies");
    expect(typeof args[3]).toBe("string");
    expect(fsSync.existsSync(args[3])).toBe(true);

    cookieFilePaths.push(args[3]);
    await cleanup();
  });

  it("should return empty args and a no-op cleanup for empty tokens", async () => {
    const { args, cleanup } = await buildAuthArgs([], "https://example.com/video");

    expect(args).toEqual([]);
    // cleanup should not throw
    await expect(cleanup()).resolves.toBeUndefined();
  });
});
