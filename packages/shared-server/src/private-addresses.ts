/**
 * Private addresses (ADR-0019): what a page fetch and a CalDAV connection refuse unless an
 * administrator allows them.
 */
import { lookup as lookupEach } from "node:dns";
import { lookup } from "node:dns/promises";
import { BlockList, isIP } from "node:net";
import type { LookupAddress } from "node:dns";
import type { LookupFunction } from "node:net";
import { Agent, buildConnector } from "undici";

/**
 * Loopback, RFC1918, CGNAT (Tailscale), benchmarking, link-local, multicast, reserved, unique-local,
 * NAT64, 6to4, Teredo, IPv4-compatible and unspecified; IPv4-mapped IPv6 matches too.
 */
const PRIVATE_ADDRESSES = new BlockList();

/* eslint-disable sonarjs/no-hardcoded-ip -- the private ranges are what is refused */
PRIVATE_ADDRESSES.addSubnet("0.0.0.0", 8, "ipv4");
PRIVATE_ADDRESSES.addSubnet("127.0.0.0", 8, "ipv4");
PRIVATE_ADDRESSES.addSubnet("10.0.0.0", 8, "ipv4");
PRIVATE_ADDRESSES.addSubnet("172.16.0.0", 12, "ipv4");
PRIVATE_ADDRESSES.addSubnet("192.168.0.0", 16, "ipv4");
PRIVATE_ADDRESSES.addSubnet("169.254.0.0", 16, "ipv4");
PRIVATE_ADDRESSES.addSubnet("100.64.0.0", 10, "ipv4");
PRIVATE_ADDRESSES.addSubnet("198.18.0.0", 15, "ipv4");
PRIVATE_ADDRESSES.addSubnet("224.0.0.0", 4, "ipv4");
PRIVATE_ADDRESSES.addSubnet("240.0.0.0", 4, "ipv4");
PRIVATE_ADDRESSES.addSubnet("::", 96, "ipv6");
PRIVATE_ADDRESSES.addSubnet("fc00::", 7, "ipv6");
PRIVATE_ADDRESSES.addSubnet("fe80::", 10, "ipv6");
PRIVATE_ADDRESSES.addSubnet("64:ff9b::", 96, "ipv6");
PRIVATE_ADDRESSES.addSubnet("2002::", 16, "ipv6");
PRIVATE_ADDRESSES.addSubnet("2001::", 32, "ipv6");
/* eslint-enable sonarjs/no-hardcoded-ip */

/** A URL's hostname as sockets and lookups take it: an IPv6 address there has brackets. */
export function unbracketed(hostname: string): string {
  return hostname.replace(/^\[|\]$/g, "");
}

/** Every address a host resolves to; an address, bracketed or not, resolves to itself. */
export function addressesOf(hostname: string): Promise<LookupAddress[]> {
  return lookup(unbracketed(hostname), { all: true });
}

export function isPrivate({ address, family }: LookupAddress): boolean {
  return PRIVATE_ADDRESSES.check(address, family === 6 ? "ipv6" : "ipv4");
}

/**
 * Whether a host is refused before anything is sent: it is, or resolves to, a private address the
 * administrator does not allow. `publicOnly` repeats the check on the address actually dialled.
 */
export async function isRefusedHost(
  hostname: string,
  allowPrivateAddresses: boolean
): Promise<boolean> {
  if (allowPrivateAddresses) return false;

  // A name that does not resolve is left to the fetch to fail.
  return (await addressesOf(hostname).catch(() => [])).some(isPrivate);
}

/** Members read the message, so it is the same for every private target; `host` is for the logs. */
export class PrivateAddressError extends Error {
  constructor(readonly host: string) {
    super(
      "This address is on a private network. An administrator can turn on Allow private addresses."
    );
  }
}

/** A socket's `lookup` that fails on a private address. A socket given an address never calls it. */
export const publicLookup: LookupFunction = (hostname, options, callback) =>
  lookupEach(hostname, options, (err, address, family) => {
    const found = typeof address === "string" ? [{ address, family }] : address;

    callback(
      !err && found.some(isPrivate) ? new PrivateAddressError(hostname) : err,
      address,
      family
    );
  });

/** Whether a host is itself a private address, which a socket connects to without a lookup. */
export function isPrivateLiteral(hostname: string): boolean {
  const address = unbracketed(hostname);
  const family = isIP(address);

  return family !== 0 && isPrivate({ address, family });
}

/**
 * Refuses private addresses as each socket connects, so a name that resolves differently the
 * second time (DNS rebinding) or a redirect cannot reach one.
 */
export function publicOnlyAgent(options: buildConnector.BuildOptions = {}): Agent {
  const connect = buildConnector({ ...options, lookup: publicLookup });

  return new Agent({
    connect: (target, callback) => {
      if (isPrivateLiteral(target.hostname)) {
        callback(new PrivateAddressError(target.hostname), null);

        return;
      }

      connect(target, callback);
    },
  });
}

const publicOnly = publicOnlyAgent();

/**
 * `fetch` that refuses private addresses unless the administrator allows them. The DOM lib's
 * RequestInit leaves out the `dispatcher` Node's fetch takes, hence the cast.
 */
export function guardedFetch(
  url: Parameters<typeof fetch>[0],
  init: RequestInit | undefined,
  allowPrivateAddresses: boolean
): Promise<Response> {
  return fetch(
    url,
    allowPrivateAddresses ? init : ({ ...init, dispatcher: publicOnly } as RequestInit)
  );
}
