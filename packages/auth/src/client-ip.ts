import { getIPFromHeader, normalizeIP } from "@better-auth/core/utils/ip";

import { SERVER_CONFIG } from "@norish/config/env-config-server";

/** The socket peer's address, which the server writes over anything a client sent under this name. */
export const PEER_ADDRESS_HEADER = "x-norish-peer-address";

/** Better Auth's `advanced.ipAddress`, which `clientIpOf` resolves with too. */
export const ipAddressOptions = () => ({
  ipAddressHeaders: ["x-forwarded-for"],
  trustedProxies: SERVER_CONFIG.TRUSTED_PROXIES,
});

/** Every header a client IP is resolved from: the forwarded chain, then the peer. */
export const CLIENT_IP_HEADERS = [...ipAddressOptions().ipAddressHeaders, PEER_ADDRESS_HEADER];

/**
 * The client's IP as Better Auth resolves it through `TRUSTED_PROXIES`, with the socket peer as
 * the last hop, so a forwarded header from an untrusted peer is never believed. Null without a peer.
 */
export function clientIpOf(headers: Headers): string | null {
  const peer = headers.get(PEER_ADDRESS_HEADER);

  if (!peer) return null;
  const options = ipAddressOptions();
  const chain = [...options.ipAddressHeaders.map((name) => headers.get(name)), peer]
    .filter(Boolean)
    .join(",");

  return getIPFromHeader(chain, options) ?? normalizeIP(peer);
}
