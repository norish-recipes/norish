import http from "node:http";
import { Readable } from "node:stream";
import type { IncomingMessage, ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, it, vi } from "vitest";

import { capRequestBody } from "@norish/api/startup/request-body-cap";
import { MAX_OCR_FILES, SPOKEN_CLIP_MAX_BYTES } from "@norish/shared/contracts/uploads";

// @vitest-environment node

const MB = 1024 * 1024;
// A photo import of MAX_OCR_FILES images is the largest body known from static config.
const STATIC_LIMIT = MAX_OCR_FILES * MB + MB;

vi.mock("@norish/config/env-config-server", () => ({
  SERVER_CONFIG: { MAX_AVATAR_FILE_SIZE: 1024 * 1024, MAX_IMAGE_FILE_SIZE: 1024 * 1024 },
}));
const lookup = vi.hoisted(() => ({
  gate: undefined as Promise<void> | undefined,
  video: 2 * 1024 * 1024,
  calls: 0,
}));

vi.mock("@norish/shared-server/config/server-config-loader", () => ({
  getMaxVideoFileSize: async () => {
    lookup.calls++;
    await lookup.gate;

    return lookup.video;
  },
}));

let server: http.Server;
let handled: number;

async function start() {
  handled = 0;
  server = http.createServer(async (req, res) => {
    if (!(await capRequestBody(req, res))) return;
    handled++;
    let size = 0;

    try {
      for await (const chunk of req) size += chunk.length;
      res.end(String(size));
    } catch {
      // aborted by the cap
    }
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));

  return (server.address() as AddressInfo).port;
}

function post(port: number, chunks: Buffer[], headers: http.OutgoingHttpHeaders) {
  return new Promise<{ status?: number; body: string; error?: Error }>((resolve) => {
    const req = http.request({ port, method: "POST", headers }, (res) => {
      let body = "";

      res.on("data", (c) => (body += c));
      res.on("end", () => resolve({ status: res.statusCode, body }));
    });

    req.on("error", (error) => resolve({ body: "", error }));
    for (const c of chunks) req.write(c);
    const sent = chunks.reduce((total, c) => total + c.length, 0);

    // A declared length that is never delivered still gets its answer from the headers alone.
    if (headers["Content-Length"] === undefined || sent >= Number(headers["Content-Length"])) {
      req.end();
    }
  });
}

afterEach(async () => {
  lookup.gate = undefined;
  lookup.video = 2 * MB;
  lookup.calls = 0;
  if (server?.listening) await new Promise((resolve) => server.close(resolve));
});

function fakeRequest() {
  const req = new Readable({ read() {} }) as unknown as IncomingMessage;

  req.headers = { "transfer-encoding": "chunked" };

  return req;
}

describe("capRequestBody", () => {
  it.each(["", "/norish"])(
    "refuses a spoken clip over its own cap under %j, before any lookup",
    async (basePath) => {
      vi.stubEnv("NEXT_PUBLIC_BASE_PATH", basePath);
      vi.resetModules();
      const { capRequestBody: cap } = await import("@norish/api/startup/request-body-cap");
      const req = fakeRequest();
      const res = { headersSent: false, writeHead: vi.fn(), end: vi.fn() };

      req.url = `${basePath}/api/trpc/speech.hear?batch=1`;
      req.headers = { "content-length": String(SPOKEN_CLIP_MAX_BYTES + 2 * MB) };

      expect(await cap(req, res as unknown as ServerResponse)).toBe(false);
      expect(res.writeHead).toHaveBeenCalledWith(413, expect.anything());
      expect(lookup.calls).toBe(0);
      vi.unstubAllEnvs();
    }
  );

  it("answers 413 for an over-limit Content-Length without handling the request", async () => {
    const port = await start();
    const res = await post(port, [Buffer.alloc(10)], { "Content-Length": STATIC_LIMIT + 1 });

    expect(res.status).toBe(413);
    expect(handled).toBe(0);
  });

  it("lets a declared length past the static limit through up to the video limit", async () => {
    lookup.video = 20 * MB;
    const port = await start();
    const res = await post(port, [Buffer.alloc(10)], { "Content-Length": 22 * MB });

    expect(res.status).toBe(413);
    expect(lookup.calls).toBe(1);

    const chunk = Buffer.alloc(MB);
    const passed = await post(port, Array(15).fill(chunk), { "Content-Length": 15 * MB });

    expect(passed.body).toBe(String(15 * MB));
    expect(lookup.calls).toBe(2);
  });

  it("passes a full photo import with a video limit below it", async () => {
    const port = await start();
    const chunk = Buffer.alloc(MB);
    const res = await post(port, Array(MAX_OCR_FILES).fill(chunk), {});

    expect(res.body).toBe(String(MAX_OCR_FILES * MB));
  });

  it("never looks up the video limit for a declared length within the static limit", async () => {
    const port = await start();
    const chunk = Buffer.alloc(1024);

    expect((await post(port, [chunk], { "Content-Length": chunk.length })).body).toBe(
      String(chunk.length)
    );
    expect(lookup.calls).toBe(0);
  });

  it("aborts a chunked body that passes the cap", async () => {
    const port = await start();
    const chunk = Buffer.alloc(MB);
    const res = await post(port, Array(12).fill(chunk), { "Transfer-Encoding": "chunked" });

    expect(res.status === 413 || res.error !== undefined).toBe(true);
    expect(res.body).not.toBe(String(12 * chunk.length));
  });

  it("passes a body under the cap through intact, chunked or not", async () => {
    const port = await start();
    const chunk = Buffer.alloc(MB);

    expect((await post(port, [chunk], {})).body).toBe(String(chunk.length));
    expect((await post(port, [chunk, chunk], { "Transfer-Encoding": "chunked" })).body).toBe(
      String(2 * chunk.length)
    );
  });

  it("caps a streamed body past the static limit by the looked-up limit", async () => {
    let release!: () => void;

    lookup.gate = new Promise<void>((resolve) => (release = resolve));
    const req = fakeRequest();
    const res = { headersSent: false, writeHead: vi.fn(), end: vi.fn() };

    const capped = capRequestBody(req, res as unknown as ServerResponse);

    // Only the bytes after the first push take the total past the limit.
    req.push(Buffer.alloc(STATIC_LIMIT - 1));
    req.push(Buffer.alloc(2));
    release();
    expect(await capped).toBe(false);
    expect(res.writeHead).toHaveBeenCalledWith(413, expect.anything());
    expect(lookup.calls).toBe(1);
  });

  it("hands a streamed body on only once the looked-up limit is known", async () => {
    let release!: () => void;

    lookup.gate = new Promise<void>((resolve) => (release = resolve));
    const req = fakeRequest();
    const res = { headersSent: false, writeHead: vi.fn(), end: vi.fn() };
    let handed = false;
    const capped = capRequestBody(req, res as unknown as ServerResponse).then((ok) => {
      handed = ok;

      return ok;
    });

    req.push(Buffer.alloc(STATIC_LIMIT + 1));
    req.push(null);
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(handed).toBe(false);
    release();
    expect(await capped).toBe(false);
  });

  it("destroys the request when the cap is passed after headers were sent", async () => {
    const req = fakeRequest();
    const res = { headersSent: true, writeHead: vi.fn(), end: vi.fn() };

    expect(await capRequestBody(req, res as unknown as ServerResponse)).toBe(true);
    req.push(Buffer.alloc(STATIC_LIMIT + 1));

    await vi.waitFor(() => expect(req.destroyed).toBe(true));
    expect(res.writeHead).not.toHaveBeenCalled();
  });
});
