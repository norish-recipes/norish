/**
 * CalDAV follows "Allow private addresses" (ADR-0019), with the real tsdav against real local
 * servers. `public.test` resolves to a public address that this file routes to this machine.
 */

// @vitest-environment node
import { execFileSync } from "node:child_process";
import dns from "node:dns";
import dnsPromises from "node:dns/promises";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import http from "node:http";
import https from "node:https";
import { syncBuiltinESMExports } from "node:module";
import net from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { RequestListener, Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { CalDavClient, testCalDavConnection } from "../../src/caldav/client";
import { readServerCertificate } from "../../src/caldav/trusted-certificate";

const setting = vi.hoisted(() => ({ allowPrivateAddresses: false }));

vi.mock("@norish/shared-server/config/server-config-loader", () => ({
  getPageRenderersConfig: async () => setting,
}));

const PUBLIC_ADDRESS = "93.184.215.14";
const REFUSED = {
  success: false,
  message:
    "This address is on a private network. An administrator can turn on Allow private addresses.",
};
const LOGIN = { username: "chef", password: "secret" };
const EVENT = {
  summary: "Lasagne",
  start: new Date(Date.UTC(2026, 7, 21, 18, 0)),
  end: new Date(Date.UTC(2026, 7, 21, 19, 0)),
};

/** What each name resolves to when it is checked first, and when a socket dials it. */
const CHECKED: Record<string, string> = { "rebind.test": PUBLIC_ADDRESS };
const DIALLED: Record<string, string> = {
  "public.test": PUBLIC_ADDRESS,
  "rebind.test": "127.0.0.1",
  localhost: "127.0.0.1",
};

type Lookup = NonNullable<net.TcpNetConnectOpts["lookup"]>;

const fakeLookup: Lookup = (host, options, callback) => {
  const address = DIALLED[host] ?? host;

  if (options.all) callback(null, [{ address, family: 4 }]);
  else callback(null, address, 4);
};

/** Sends sockets for the public address to this machine, after any lookup of theirs allowed it. */
function routePublicAddressHere() {
  const connect = net.connect.bind(net) as (options: net.TcpNetConnectOpts) => net.Socket;

  vi.spyOn(net, "connect").mockImplementation(((options: net.TcpNetConnectOpts) =>
    connect({
      ...options,
      lookup: (host, lookupOptions, callback) =>
        (options.lookup ?? fakeLookup)(host, lookupOptions, (err, found) => {
          if (err) return callback(err, found);
          const address = typeof found === "string" ? found : found[0]!.address;
          const here = address === PUBLIC_ADDRESS ? "127.0.0.1" : address;

          if (lookupOptions.all) callback(null, [{ address: here, family: 4 }]);
          else callback(null, here, 4);
        }),
    })) as typeof net.connect);
}

const multistatus = (href: string, prop: string) =>
  `<?xml version="1.0"?><d:multistatus xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:caldav">
  <d:response><d:href>${href}</d:href><d:propstat><d:prop>${prop}</d:prop>
  <d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response></d:multistatus>`;

/** The least a CalDAV server answers for tsdav to log in, list a calendar and write an event. */
function caldavServer(home = "/home/"): RequestListener {
  const answers: Record<string, string> = {
    "/": multistatus(
      "/",
      "<d:current-user-principal><d:href>/me/</d:href></d:current-user-principal>"
    ),
    "/me/": multistatus(
      "/me/",
      `<c:calendar-home-set><d:href>${home}</d:href></c:calendar-home-set>`
    ),
    "/home/": multistatus(
      "/home/meals/",
      `<d:displayname>Meals</d:displayname>
       <d:resourcetype><d:collection/><c:calendar/></d:resourcetype>
       <c:supported-calendar-component-set><c:comp name="VEVENT"/></c:supported-calendar-component-set>`
    ),
    "/home/meals/": multistatus("/home/meals/", "<d:supported-report-set/>"),
  };

  return (request, response) => {
    const answer = request.method === "PROPFIND" && answers[request.url ?? ""];

    if (request.method === "PUT") response.writeHead(201).end();
    else if (answer) response.writeHead(207, { "Content-Type": "application/xml" }).end(answer);
    else response.writeHead(404).end();
  };
}

const servers: net.Server[] = [];

/** A server on this machine, and how many connections have reached it. */
async function listen(server: net.Server | Server) {
  const reached = { port: 0, connections: 0 };

  server.on("connection", () => (reached.connections += 1));
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  servers.push(server);
  reached.port = (server.address() as AddressInfo).port;

  return reached;
}

async function closedPort() {
  const server = net.createServer();
  const { port } = await listen(server);

  await new Promise((resolve) => server.close(resolve));

  return port;
}

const test = (serverUrl: string, trustedCertificate?: string) =>
  testCalDavConnection({ ...LOGIN, serverUrl, trustedCertificate });

beforeEach(() => {
  setting.allowPrivateAddresses = false;
  vi.spyOn(dns, "lookup").mockImplementation(fakeLookup as unknown as typeof dns.lookup);
  vi.spyOn(dnsPromises, "lookup").mockImplementation((async (host: string) => [
    { address: CHECKED[host] ?? DIALLED[host] ?? host, family: 4 },
  ]) as unknown as typeof dnsPromises.lookup);
  routePublicAddressHere();
  syncBuiltinESMExports();
});

afterEach(() => {
  vi.restoreAllMocks();
  syncBuiltinESMExports();
});

afterAll(() => servers.forEach((server) => server.close()));

describe("with private addresses refused", () => {
  it("answers the same for an open, a closed and a non-HTTP port, and connects to none", async () => {
    const calendar = await listen(http.createServer(caldavServer()));
    const other = await listen(net.createServer((socket) => socket.end("SSH-2.0-x\r\n")));

    for (const port of [calendar.port, other.port, await closedPort()]) {
      for (const host of ["127.0.0.1", "localhost", "[::1]", "[::ffff:127.0.0.1]"]) {
        expect(await test(`http://${host}:${port}/`)).toEqual(REFUSED);
        expect(await test(`https://${host}:${port}/`)).toEqual(REFUSED);
      }
    }
    expect([calendar.connections, other.connections]).toEqual([0, 0]);
  });

  it("gives the listing and the sync write the same reason", async () => {
    const calendar = await listen(http.createServer(caldavServer()));
    const client = new CalDavClient({ ...LOGIN, serverUrl: `http://127.0.0.1:${calendar.port}` });

    await expect(client.fetchCalendars()).rejects.toThrow(REFUSED.message);
    await expect(client.createEvent(EVENT)).rejects.toThrow(REFUSED.message);
    await expect(client.deleteEvent("uid")).rejects.toThrow(REFUSED.message);
    expect(calendar.connections).toBe(0);
  });

  it("refuses a name that turns private when it connects", async () => {
    const calendar = await listen(http.createServer(caldavServer()));

    expect(await test(`http://rebind.test:${calendar.port}/`)).toEqual(REFUSED);
    expect(calendar.connections).toBe(0);
  });

  it("reaches a public server", async () => {
    const calendar = await listen(http.createServer(caldavServer()));

    expect(await test(`http://public.test:${calendar.port}/`)).toMatchObject({
      success: true,
      calendars: [{ displayName: "Meals" }],
    });
  });

  it("still says why a public server failed", async () => {
    const { message } = await test(`http://public.test:${await closedPort()}/`);

    expect(message).toMatch(/^fetch failed: .*ECONNREFUSED/);
  });

  it("refuses a public server's redirect to a private host", async () => {
    const calendar = await listen(http.createServer(caldavServer()));
    const redirecting = await listen(
      http.createServer((request, response) =>
        response
          .writeHead(307, { Location: `http://127.0.0.1:${calendar.port}${request.url}` })
          .end()
      )
    );

    expect(await test(`http://public.test:${redirecting.port}/`)).toEqual(REFUSED);
    expect(redirecting.connections).toBeGreaterThan(0);
    expect(calendar.connections).toBe(0);
  });

  it("refuses a calendar home a public server places on a private host", async () => {
    const calendar = await listen(http.createServer(caldavServer()));
    const pointing = await listen(
      http.createServer(caldavServer(`http://127.0.0.1:${calendar.port}/home/`))
    );

    expect(await test(`http://public.test:${pointing.port}/`)).toEqual(REFUSED);
    expect(pointing.connections).toBeGreaterThan(0);
    expect(calendar.connections).toBe(0);
  });
});

describe("with private addresses allowed", () => {
  it("lists calendars and writes an event", async () => {
    setting.allowPrivateAddresses = true;
    const calendar = await listen(http.createServer(caldavServer()));
    const serverUrl = `http://127.0.0.1:${calendar.port}/`;

    expect(await test(serverUrl)).toMatchObject({
      success: true,
      calendars: [{ displayName: "Meals", url: `${serverUrl}home/meals/` }],
    });
    await expect(
      new CalDavClient({ ...LOGIN, serverUrl }).createEvent({ ...EVENT, uid: "dinner" })
    ).resolves.toMatchObject({ href: `${serverUrl}home/meals/dinner.ics` });
  });
});

const hasOpenssl = (() => {
  try {
    execFileSync("openssl", ["version"]);

    return true;
  } catch {
    return false;
  }
})();

describe.skipIf(!hasOpenssl)("a server with its own certificate", () => {
  const dir = mkdtempSync(join(tmpdir(), "caldav-private-"));
  let calendar: Awaited<ReturnType<typeof listen>>;
  let cert: string;

  beforeAll(async () => {
    const command =
      "req -x509 -newkey rsa:2048 -nodes -days 2 -subj /CN=localhost -keyout key -out crt " +
      "-addext subjectAltName=DNS:localhost,DNS:rebind.test,IP:127.0.0.1";

    execFileSync("openssl", command.split(" "), { cwd: dir, stdio: "ignore" });
    cert = readFileSync(join(dir, "crt"), "utf8");
    const key = readFileSync(join(dir, "key"), "utf8");

    calendar = await listen(https.createServer({ key, cert }, caldavServer()));
  });

  afterAll(() => rmSync(dir, { recursive: true, force: true }));

  it("is never connected to while refused, trusted or not", async () => {
    for (const host of ["127.0.0.1", "localhost", "rebind.test"]) {
      const url = `https://${host}:${calendar.port}/`;

      expect(await test(url)).toEqual(REFUSED);
      expect(await test(url, cert)).toEqual(REFUSED);
      expect(await readServerCertificate(url, false)).toBeNull();
    }
    expect(calendar.connections).toBe(0);
  });

  it("is offered, trusted and listed while allowed, and refused again after", async () => {
    const url = `https://localhost:${calendar.port}/`;

    setting.allowPrivateAddresses = true;
    const { untrustedCertificate } = await test(url);

    expect(untrustedCertificate?.pem).toBe(cert);
    expect(await test(url, cert)).toMatchObject({
      success: true,
      calendars: [{ displayName: "Meals" }],
    });

    setting.allowPrivateAddresses = false;
    expect(await test(url, cert)).toEqual(REFUSED);
  });
});
