import http from "node:http";
import { Readable } from "node:stream";
import type { IncomingMessage, ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, it, vi } from "vitest";

import { capRequestBody } from "@norish/api/startup/request-body-cap";

// @vitest-environment node

const LIMIT = 3 * 1024 * 1024; // 1 + 1 + 1 MB margin

vi.mock("@norish/config/env-config-server", () => ({
  SERVER_CONFIG: { MAX_AVATAR_FILE_SIZE: 1024 * 1024, MAX_IMAGE_FILE_SIZE: 1024 * 1024 },
}));
const lookup = vi.hoisted(() => ({ gate: undefined as Promise<void> | undefined }));

vi.mock("@norish/shared-server/config/server-config-loader", () => ({
  getMaxVideoFileSize: async () => {
    await lookup.gate;

    return 2 * 1024 * 1024;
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
    // A declared length that is never delivered still gets its answer from the headers alone.
    if (headers["Content-Length"] === undefined) req.end();
  });
}

afterEach(async () => {
  lookup.gate = undefined;
  if (server?.listening) await new Promise((resolve) => server.close(resolve));
});

function fakeRequest() {
  const req = new Readable({ read() {} }) as unknown as IncomingMessage;

  req.headers = { "transfer-encoding": "chunked" };

  return req;
}

describe("capRequestBody", () => {
  it("answers 413 for an over-limit Content-Length without handling the request", async () => {
    const port = await start();
    const res = await post(port, [Buffer.alloc(10)], {
      "Content-Length": LIMIT + 1,
    });

    expect(res.status).toBe(413);
    expect(handled).toBe(0);
  });

  it("aborts a chunked body that passes the cap", async () => {
    const port = await start();
    const chunk = Buffer.alloc(1024 * 1024);
    const res = await post(port, [chunk, chunk, chunk, chunk], { "Transfer-Encoding": "chunked" });

    expect(res.status === 413 || res.error !== undefined).toBe(true);
    expect(res.body).not.toBe(String(4 * chunk.length));
  });

  it("passes a body under the cap through intact, chunked or not", async () => {
    const port = await start();
    const chunk = Buffer.alloc(1024 * 1024);

    expect((await post(port, [chunk], {})).body).toBe(String(chunk.length));
    expect((await post(port, [chunk, chunk], { "Transfer-Encoding": "chunked" })).body).toBe(
      String(2 * chunk.length)
    );
  });

  it("counts bytes that arrive while the limit lookup is pending", async () => {
    let release!: () => void;

    lookup.gate = new Promise<void>((resolve) => (release = resolve));
    const req = fakeRequest();
    const res = { headersSent: false, writeHead: vi.fn(), end: vi.fn() };
    const result = capRequestBody(req, res as unknown as ServerResponse);

    req.push(Buffer.alloc(LIMIT + 1));
    release();

    expect(await result).toBe(false);
    expect(res.writeHead).toHaveBeenCalledWith(413, expect.anything());
  });

  it("destroys the request when the cap is passed after headers were sent", async () => {
    const req = fakeRequest();
    const res = { headersSent: true, writeHead: vi.fn(), end: vi.fn() };

    expect(await capRequestBody(req, res as unknown as ServerResponse)).toBe(true);
    req.push(Buffer.alloc(LIMIT + 1));

    expect(res.writeHead).not.toHaveBeenCalled();
    expect(req.destroyed).toBe(true);
  });
});
