/**
 * The proxy the Chromium browser loads pages through while private addresses are refused
 * (ADR-0019). Chromium sends everything a page asks for through it, the WebSocket, iframe and worker
 * requests its CDP session does not see included, and leaves the name lookups to it.
 */
import { randomBytes } from "node:crypto";
import { once } from "node:events";
import { createServer, request, STATUS_CODES } from "node:http";
import { connect } from "node:net";
import { pipeline } from "node:stream";
import type { IncomingMessage } from "node:http";
import type { AddressInfo, Socket } from "node:net";

import { parserLogger as log } from "@norish/shared-server/logger";
import {
  isPrivateLiteral,
  PrivateAddressError,
  publicLookup,
  unbracketed,
} from "@norish/shared-server/private-addresses";

export interface PublicProxy {
  /** As Playwright's `proxy` context option takes it */
  settings: { server: string; username: string; password: string };
  close: () => void;
}

/** Whether a browser at this endpoint can reach Norish: one behind TLS is hosted elsewhere. */
export function canReachNorish(endpoint: string): boolean {
  return /^(?:http|ws):/.test(endpoint);
}

/** What a request without the proxy's password is answered with. */
const PASSWORD_NEEDED = { "proxy-authenticate": 'Basic realm="norish"' };

/** Opens a proxy for one render, on the address Norish reaches the browser from. */
export async function openPublicProxy(endpoint: string, timeoutMs: number): Promise<PublicProxy> {
  const username = "norish";
  const password = randomBytes(24).toString("hex");
  const authorization = `Basic ${Buffer.from(`${username}:${password}`).toString("base64")}`;
  const isAllowed = ({ headers }: IncomingMessage) =>
    headers["proxy-authorization"] === authorization;
  const clients = new Set<Socket>();
  const server = createServer();

  server.on("connection", (client) => {
    clients.add(client);
    client.on("close", () => clients.delete(client));
  });

  // An http:// request arrives whole, with the full address on its first line.
  server.on("request", (incoming, outgoing) => {
    const refuse = (error: unknown) => {
      log.debug({ err: error, url: incoming.url }, "The Chromium proxy failed a request");
      if (outgoing.headersSent) outgoing.destroy();
      else outgoing.writeHead(403).end("Forbidden");
    };

    if (!isAllowed(incoming)) {
      outgoing.writeHead(407, PASSWORD_NEEDED).end();

      return;
    }

    try {
      const url = new URL(incoming.url ?? "");
      const headers = { ...incoming.headers };

      delete headers["proxy-authorization"];
      delete headers["proxy-connection"];
      if (isPrivateLiteral(url.hostname)) throw new PrivateAddressError(url.hostname);

      const onward = request(url, {
        method: incoming.method,
        headers,
        lookup: publicLookup,
        agent: false,
      });

      onward.on("error", refuse);
      onward.on("response", (answer) => {
        try {
          outgoing.writeHead(answer.statusCode ?? 502, answer.headers);
          pipeline(answer, outgoing, () => {});
        } catch (error) {
          // A status Node will not repeat, such as 099.
          answer.destroy();
          refuse(error);
        }
      });
      outgoing.on("close", () => onward.destroy());
      pipeline(incoming, onward, () => {});
    } catch (error) {
      refuse(error);
    }
  });

  // An https:// or WebSocket request asks for a tunnel.
  server.on("connect", (incoming: IncomingMessage, client: Socket, head: Buffer) => {
    const answer = (status: number, headers: Record<string, string> = {}) =>
      client.end(
        [
          `HTTP/1.1 ${status} ${STATUS_CODES[status]}`,
          ...Object.entries(headers).map(([name, value]) => `${name}: ${value}`),
          "content-length: 0\r\n\r\n",
        ].join("\r\n")
      );
    const refuse = (error: unknown) => {
      log.debug({ err: error, url: incoming.url }, "The Chromium proxy failed a tunnel");
      answer(403);
    };

    client.on("error", () => client.destroy());

    if (!isAllowed(incoming)) {
      answer(407, PASSWORD_NEEDED);

      return;
    }

    try {
      const { hostname, port } = new URL(`http://${incoming.url}`);

      if (isPrivateLiteral(hostname)) throw new PrivateAddressError(hostname);

      const onward = connect({
        host: unbracketed(hostname),
        port: Number(port) || 80,
        lookup: publicLookup,
      });

      client.on("close", () => onward.destroy());
      onward.once("error", refuse);
      onward.once("connect", () => {
        onward.off("error", refuse);
        client.write("HTTP/1.1 200 Connection Established\r\n\r\n");
        onward.write(head);
        pipeline(client, onward, () => {});
        pipeline(onward, client, () => {});
      });
    } catch (error) {
      refuse(error);
    }
  });

  server.listen(0, await addressFacing(endpoint, timeoutMs));
  await once(server, "listening");

  const { address, family, port } = server.address() as AddressInfo;

  return {
    settings: {
      server: `http://${family === "IPv6" ? `[${address}]` : address}:${port}`,
      username,
      password,
    },
    close: () => {
      server.close();
      for (const client of clients) client.destroy();
    },
  };
}

/** Norish's own address on the network it shares with the endpoint. */
async function addressFacing(endpoint: string, timeoutMs: number): Promise<string | undefined> {
  const { hostname, port } = new URL(endpoint);
  const socket = connect({ host: unbracketed(hostname), port: Number(port) || 80 });

  try {
    await once(socket, "connect", { signal: AbortSignal.timeout(timeoutMs) });

    return socket.localAddress;
  } finally {
    socket.destroy();
  }
}
