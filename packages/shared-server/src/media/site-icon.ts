import { load } from "cheerio";
import sharp from "sharp";

import {
  claimSiteIcon,
  confirmMissingSiteIcon,
  saveSiteIcon,
} from "@norish/db/repositories/site-icons";
import { getPageRenderersConfig } from "@norish/shared-server/config/server-config-loader";
import { guardedFetch } from "@norish/shared-server/private-addresses";
import { urlHost } from "@norish/shared/lib/url-host";

import { ICON_SIZE, siteIconsDir, storeIcon } from "./icon-file";

const MAX_BYTES = 1024 * 1024;
const MAX_REDIRECTS = 3;
const MAX_INPUT_PIXELS = 4096 * 4096;
const DECODE_TIMEOUT_SECONDS = 3;
const FETCH_TIMEOUT_MS = 10_000;
const HTTPS_PROBE_MS = FETCH_TIMEOUT_MS / 2;
const PNG = Buffer.from("89504e470d0a1a0a", "hex");

function webAddress(href: string, base: string): string | null {
  const url = URL.parse(href, base);

  if (!url || (url.protocol !== "http:" && url.protocol !== "https:")) return null;
  url.hash = "";

  return url.href;
}

function declaredSize(sizes: string): number {
  let largest = 0;

  for (const size of sizes.toLowerCase().split(/\s+/)) {
    if (size === "any") return Infinity;
    const match = /^(\d+)x(\d+)$/.exec(size);

    if (match) largest = Math.max(largest, Math.min(Number(match[1]), Number(match[2])));
  }

  return largest;
}

export function declaredIcon(html: string, page: string): string | null {
  const $ = load(html);
  const base = webAddress($("base[href]").first().attr("href") ?? "", page) ?? page;
  let best: string | null = null;
  let largest = -1;

  for (const link of $("link[rel][href]")) {
    const { rel, href, sizes } = link.attribs;

    if (!rel || !href?.trim()) continue;
    const tokens = rel.toLowerCase().split(/\s+/);

    if (!tokens.includes("icon") && !tokens.includes("apple-touch-icon")) continue;
    const url = webAddress(href.trim(), base);
    const size = declaredSize(sizes ?? "");

    if (url && size > largest) {
      largest = size;
      best = url;
    }
  }

  return best;
}

/** An ICO directory names each image by byte range. Only its PNG frames are portable to sharp. */
function largestPng(ico: Buffer): Buffer | null {
  if (ico.length < 6) return null;
  const count = ico.readUInt16LE(4);
  const end = 6 + count * 16;

  if (end > ico.length) return null;
  let largest = 0;
  let best: Buffer | null = null;

  for (let at = 6; at < end; at += 16) {
    const size = Math.min(ico[at] || 256, ico[at + 1] || 256);
    const length = ico.readUInt32LE(at + 8);
    const start = ico.readUInt32LE(at + 12);

    if (size <= largest || start < end || start + length > ico.length) continue;
    const frame = ico.subarray(start, start + length);

    if (frame.subarray(0, PNG.length).equals(PNG)) {
      largest = size;
      best = frame;
    }
  }

  return best;
}

export async function makeSiteIcon(bytes: Buffer): Promise<Buffer | null> {
  const image = bytes.length >= 4 && bytes.readUInt32LE(0) === 65536 ? largestPng(bytes) : bytes;

  if (!image?.length) return null;
  try {
    return await sharp(image, { limitInputPixels: MAX_INPUT_PIXELS })
      .timeout({ seconds: DECODE_TIMEOUT_SECONDS })
      .resize(ICON_SIZE, ICON_SIZE, { fit: "contain", background: "transparent" })
      .webp()
      .toBuffer();
  } catch (error) {
    // A site may return an HTML error page with a successful status.
    if (
      error instanceof Error &&
      error.message === "Input buffer contains unsupported image format"
    ) {
      return null;
    }
    throw error;
  }
}

async function readPage(
  url: string,
  signal: AbortSignal,
  allowPrivate: boolean,
  kind: "home" | "icon"
) {
  let address: string | null = url;

  for (let hop = 0; address && hop <= MAX_REDIRECTS; hop++) {
    const response = await guardedFetch(
      address,
      { signal, redirect: "manual" },
      allowPrivate
    ).catch(() => null);

    if (!response) return hop === 0 ? "unreachable" : "unavailable";
    const location = response.headers.get("location");

    if (!response.ok) {
      await response.body?.cancel();
      if (response.status >= 400 && response.status < 500) return null;
      if (!location || ![301, 302, 303, 307, 308].includes(response.status)) {
        return "unavailable";
      }
      address = webAddress(location, address);
      continue;
    }
    const reader = response.body?.getReader();

    if (!reader) return null;
    const chunks: Uint8Array[] = [];
    let length = 0;

    while (true) {
      const { done, value } = await reader.read();

      if (done) return { address, bytes: Buffer.concat(chunks, length) };
      const remaining = MAX_BYTES - length;

      if (kind === "home" && value.length >= remaining) {
        chunks.push(value.subarray(0, remaining));
        await reader.cancel();

        return { address, bytes: Buffer.concat(chunks, MAX_BYTES) };
      }
      if (value.length > remaining) {
        await reader.cancel();

        return null;
      }
      chunks.push(value);
      length += value.length;
    }
  }

  return "unavailable";
}

type SiteIconResult = Buffer | "missing" | "unavailable";

export async function downloadSiteIcon(origin: string): Promise<SiteIconResult> {
  const { allowPrivateAddresses } = await getPageRenderersConfig();
  const signal = AbortSignal.timeout(FETCH_TIMEOUT_MS);
  const secure = new URL(origin);
  const canFallback = secure.protocol === "http:";

  secure.protocol = "https:";
  const readHome = (url: string, timeout: AbortSignal) =>
    readPage(url, timeout, allowPrivateAddresses, "home").catch(() => "unavailable");
  let base = secure.origin;
  let page = await readHome(base, canFallback ? AbortSignal.timeout(HTTPS_PROBE_MS) : signal);

  if (page === "unreachable" && canFallback) {
    base = origin;
    page = await readHome(base, signal);
  }
  let unavailable = typeof page === "string";
  const home = typeof page === "string" ? null : page;
  const declared = home && declaredIcon(home.bytes.toString(), home.address);

  base = home?.address ?? base;
  const candidates = new Set([
    declared,
    new URL("/apple-touch-icon.png", base).href,
    new URL("/favicon.ico", base).href,
  ]);

  for (const url of candidates) {
    if (!url) continue;
    if (signal.aborted) return "unavailable";
    try {
      const response = await readPage(url, signal, allowPrivateAddresses, "icon");

      if (typeof response === "string") {
        unavailable = true;
        continue;
      }
      const icon = response && (await makeSiteIcon(response.bytes));

      if (icon) return icon;
    } catch {
      unavailable = true;
    }
  }

  return unavailable ? "unavailable" : "missing";
}

export async function fetchMissingSiteIcon(origin: string): Promise<void> {
  const host = urlHost(origin);
  const triedAt = new Date();

  if (!(await claimSiteIcon(host, triedAt))) return;
  const icon = await downloadSiteIcon(origin);

  if (icon === "missing") await confirmMissingSiteIcon(host, triedAt);
  else if (Buffer.isBuffer(icon)) await saveSiteIcon(host, await storeIcon(siteIconsDir(), icon));
}
