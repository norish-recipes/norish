// @vitest-environment node
/**
 * The proxy the Chromium browser loads pages through while private addresses are refused
 * (ADR-0019), over real sockets. `site.test` stands for a public site: only its lookup is faked.
 */
import { once } from "node:events";
import { createServer, request } from "node:http";
import { createServer as createTcpServer } from "node:net";
import type { IncomingMessage, Server } from "node:http";
import type { AddressInfo, LookupFunction, Socket } from "node:net";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { PublicProxy } from "@norish/shared-server/public-proxy";
import { openPublicProxy } from "@norish/shared-server/public-proxy";

vi.mock("@norish/shared-server/logger", () => ({ parserLogger: { debug: vi.fn() } }));
vi.mock("@norish/shared-server/private-addresses", async (original) => {
  const real = await original<{ publicLookup: LookupFunction }>();
  const publicLookup: LookupFunction = (hostname, options, callback) => {
    if (hostname !== "site.test") return real.publicLookup(hostname, options, callback);
    if (options.all) callback(null, [{ address: "127.0.0.1", family: 4 }]);
    else callback(null, "127.0.0.1", 4);
  };

  return { ...real, publicLookup };
});

let site: Server;
let sitePort: number;
let received: IncomingMessage[];
let proxy: PublicProxy;

const portOf = (server: { address: () => unknown }) => (server.address() as AddressInfo).port;
const password = ({ settings }: PublicProxy) => ({
  "proxy-authorization": `Basic ${Buffer.from(`${settings.username}:${settings.password}`).toString("base64")}`,
});

/** An http:// request through the proxy, as Chromium sends one. */
async function get(url: string, headers: Record<string, string> = password(proxy)) {
  const { hostname, port } = new URL(proxy.settings.server);
  const sent = request({ hostname, port, path: url, headers: { host: "site.test", ...headers } });

  sent.end();

  const [answer] = (await once(sent, "response")) as [IncomingMessage];

  return {
    status: answer.statusCode,
    headers: answer.headers,
    body: (await answer.toArray()).join(""),
  };
}

/** A tunnel through the proxy, and the status it was answered with. */
async function tunnel(target: string, headers: Record<string, string> = password(proxy)) {
  const { hostname, port } = new URL(proxy.settings.server);
  const sent = request({ hostname, port, method: "CONNECT", path: target, headers });

  sent.end();

  const [answer, socket] = (await once(sent, "connect")) as [IncomingMessage, Socket];

  return { status: answer.statusCode, socket };
}

beforeEach(async () => {
  received = [];
  site = createServer((incoming, outgoing) => {
    received.push(incoming);
    outgoing.writeHead(201, { "set-cookie": ["a=1", "b=2"] }).end("recipe");
  });
  site.listen(0);
  await once(site, "listening");
  sitePort = portOf(site);
  // The site stands in for the browser's endpoint too: all it takes is a connection.
  proxy = await openPublicProxy(`http://127.0.0.1:${sitePort}/`, 5_000);
});

afterEach(() => {
  proxy.close();
  site.close();
  site.closeAllConnections();
});

describe("a public site", () => {
  it("answers through the proxy, and never sees its password", async () => {
    await expect(get(`http://site.test:${sitePort}/r?x=1`)).resolves.toMatchObject({
      status: 201,
      headers: { "set-cookie": ["a=1", "b=2"] },
      body: "recipe",
    });
    expect(received.map(({ url }) => url)).toEqual(["/r?x=1"]);
    expect(received[0]?.headers).not.toHaveProperty("proxy-authorization");
  });

  it("is reached through a tunnel, which ends with the proxy", async () => {
    const { status, socket } = await tunnel(`site.test:${sitePort}`);

    expect(status).toBe(200);
    socket.write("GET /tunnelled HTTP/1.1\r\nhost: site.test\r\n\r\n");
    expect(String((await once(socket, "data"))[0])).toContain("201 Created");

    const closed = once(socket, "close");

    socket.on("error", () => {});
    proxy.close();
    await closed;
  });

  it("is let go when the browser gives up on it before it answers", async () => {
    const slow = createTcpServer();

    slow.listen(0);
    await once(slow, "listening");

    try {
      const { hostname, port } = new URL(proxy.settings.server);
      const path = `http://site.test:${portOf(slow)}/`;
      const sent = request({ hostname, port, path, headers: password(proxy) });

      sent.on("error", () => {});
      sent.end();

      const [held] = (await once(slow, "connection")) as [Socket];
      const released = once(held.resume(), "close");

      sent.destroy();
      await released;
      await expect(get(`http://site.test:${sitePort}/`)).resolves.toMatchObject({ status: 201 });
    } finally {
      slow.close();
    }
  });

  it("cannot bring the server down with a status Node will not repeat", async () => {
    const odd = createTcpServer((socket) => {
      socket.on("error", () => {});
      socket.end("HTTP/1.1 099 Odd\r\ncontent-length: 0\r\n\r\n");
    });

    odd.listen(0);
    await once(odd, "listening");

    try {
      await expect(get(`http://site.test:${portOf(odd)}/`)).resolves.toMatchObject({ status: 403 });
    } finally {
      odd.close();
    }
  });
});

describe("what it refuses", () => {
  // An address, other ways to write one, and a name that resolves to one.
  it.each(["127.0.0.1", "[::1]", "[::ffff:127.0.0.1]", "2130706433", "0.0.0.0", "localhost"])(
    "sends nothing to %s",
    async (host) => {
      await expect(get(`http://${host}:${sitePort}/`)).resolves.toMatchObject({ status: 403 });
      await expect(tunnel(`${host}:${sitePort}`)).resolves.toMatchObject({ status: 403 });
      expect(received).toEqual([]);
    }
  );

  it("sends nothing for anyone without its password", async () => {
    const wrong = { "proxy-authorization": "Basic bm9yaXNoOng=" };

    for (const headers of [{}, wrong]) {
      await expect(get(`http://site.test:${sitePort}/`, headers)).resolves.toMatchObject({
        status: 407,
      });
      await expect(tunnel(`site.test:${sitePort}`, headers)).resolves.toMatchObject({
        status: 407,
      });
    }
    expect(received).toEqual([]);
  });
});

it("fails when nothing answers at the browser's endpoint", async () => {
  const gone = createTcpServer();

  gone.listen(0);
  await once(gone, "listening");

  const port = portOf(gone);

  gone.close();
  await once(gone, "close");
  await expect(openPublicProxy(`http://127.0.0.1:${port}/`, 5_000)).rejects.toThrow("ECONNREFUSED");
});
