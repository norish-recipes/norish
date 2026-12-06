import { BASE_PATH, stripBasePath } from "./base-path";
import { deviceKindFromUserAgent } from "./device-kind";

/** The app's link scheme and Android package, as `apps/mobile/app.json` sets them. */
const APP_SCHEME = "norish";
const ANDROID_PACKAGE = "dev.norish.app";

/** The query parameter an app link names its server's public address in. */
export const APP_LINK_SERVER = "server";

/** The random bytes a token is minted from, as base64url: a Share Link's and an invite's. */
export const SHARE_LINK_TOKEN_BYTES = 24;
export const INVITE_TOKEN_BYTES = 32;

const base64urlOf = (bytes: number) => new RegExp(`^[A-Za-z0-9_-]{${Math.ceil((bytes * 4) / 3)}}$`);
const TOKEN_SHAPE = {
  share: base64urlOf(SHARE_LINK_TOKEN_BYTES),
  invite: base64urlOf(INVITE_TOKEN_BYTES),
} as const;
const RECIPE_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** A server address as one comparable string (scheme, host, port, base path); null for one with
 * credentials, a query, a fragment, a scheme other than http(s), or none that parses. */
export function serverKey(address: string): string | null {
  let url: URL;

  try {
    url = new URL(address);
  } catch {
    return null;
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") return null;
  if (url.username || url.password || url.search || url.hash) return null;

  let path = url.pathname;

  while (path.endsWith("/")) path = path.slice(0, -1);

  return `${url.origin}${path}`;
}

/** An invite or Share Link the app opens (`recipeId` a recipe of a shared cookbook). */
export type AppLink = {
  kind: "invite" | "share";
  token: string;
  recipeId: string | null;
  server: string | null;
};

/** The invite or Share Link an app path (`/share/<token>…?server=…`) names; null for any other. */
export function appLinkFromPath(path: string): AppLink | null {
  let url: URL;

  try {
    url = new URL(path, "app://link");
  } catch {
    return null;
  }

  const [kind, token, recipes, recipeId, ...rest] = url.pathname.split("/").filter(Boolean);

  if ((kind !== "invite" && kind !== "share") || !token || rest.length > 0) return null;
  if (recipes !== undefined && (kind !== "share" || recipes !== "recipes" || !recipeId)) {
    return null;
  }

  return {
    kind,
    token,
    recipeId: recipeId ?? null,
    server: url.searchParams.get(APP_LINK_SERVER),
  };
}

/** Where a link belongs, against the app's Server Address: this server, another one, or nowhere
 * (no server named, or a token or recipe the server never issues), which opens as a dead link. */
export function linkPlace(link: AppLink, address: string | null): "here" | "elsewhere" | "refused" {
  const server = link.server === null ? null : serverKey(link.server);

  if (server === null || !TOKEN_SHAPE[link.kind].test(link.token)) return "refused";
  if (link.recipeId !== null && !RECIPE_ID.test(link.recipeId)) return "refused";

  return address !== null && serverKey(address) === server ? "here" : "elsewhere";
}

/** The phone a user agent is, for opening the app: tablets and desktops are neither. */
export function phoneOf(userAgent: string): "android" | "ios" | null {
  if (deviceKindFromUserAgent(userAgent) !== "phone") return null;
  if (/iPhone|iPod/.test(userAgent)) return "ios";

  return /Android/.test(userAgent) ? "android" : null;
}

/** The link that opens a server page in the app: its route below the base path, naming the server's
 * public address. Android's is an intent whose fallback is the page, so a phone without the app stays. */
export function appLinkOf(phone: "android" | "ios", page: URL, basePath = BASE_PATH): string {
  const route = stripBasePath(page.pathname, basePath).replace(/^\/+/, "");
  const target = `${route}?${APP_LINK_SERVER}=${encodeURIComponent(page.origin + basePath)}`;

  return phone === "ios"
    ? `${APP_SCHEME}://${target}`
    : `intent://${target}#Intent;scheme=${APP_SCHEME};package=${ANDROID_PACKAGE};` +
        `S.browser_fallback_url=${encodeURIComponent(page.href)};end`;
}
