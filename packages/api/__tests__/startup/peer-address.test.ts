import http from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, it } from "vitest";

import { writePeerAddress } from "@norish/api/startup/peer-address";
import { PEER_ADDRESS_HEADER } from "@norish/auth/client-ip";

// @vitest-environment node

let server: http.Server;

afterEach(async () => {
  if (server?.listening) await new Promise((resolve) => server.close(resolve));
});

/** What the handler sees under the peer header, for a request sending `headers`. */
async function seenPeer(headers: http.OutgoingHttpHeaders) {
  server = http.createServer((req, res) => {
    writePeerAddress(req);
    res.end(JSON.stringify(req.headers[PEER_ADDRESS_HEADER]));
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;

  return new Promise<unknown>((resolve, reject) => {
    http
      .get({ port, host: "127.0.0.1", headers }, (res) => {
        let body = "";

        res.on("data", (chunk) => (body += chunk));
        res.on("end", () => resolve(JSON.parse(body)));
      })
      .on("error", reject);
  });
}

describe("writePeerAddress", () => {
  it("writes the socket's address for a request that sent none", async () => {
    expect(await seenPeer({})).toBe("127.0.0.1");
  });

  it("replaces a client's own value, in any case and sent twice", async () => {
    expect(await seenPeer({ "X-Norish-PEER-Address": ["6.6.6.6", "7.7.7.7"] })).toBe("127.0.0.1");
  });
});
