import type { IncomingMessage } from "node:http";

import { PEER_ADDRESS_HEADER } from "@norish/auth/client-ip";

/** Writes the socket peer over any value a client sent under the peer header, as Next drops the socket. */
export function writePeerAddress(req: IncomingMessage): void {
  req.headers[PEER_ADDRESS_HEADER] = req.socket.remoteAddress ?? "";
}
