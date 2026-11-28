import { deviceKindFromUserAgent } from "./device-kind";

/** The app's link scheme and Android package, as `apps/mobile/app.json` sets them. */
const APP_SCHEME = "norish";
const ANDROID_PACKAGE = "dev.norish.app";

/** The query parameter an app link names its server's origin in. */
export const APP_LINK_SERVER = "server";

/** A server page's path in the app: the app mirrors `/share/…` and `/invite/…`. */
const appTarget = (path: string, origin: string) =>
  `${path.replace(/^\/+/, "")}?${APP_LINK_SERVER}=${encodeURIComponent(origin)}`;

/** The phone a user agent is, for opening the app: tablets and desktops are neither. */
export function phoneOf(userAgent: string): "android" | "ios" | null {
  if (deviceKindFromUserAgent(userAgent) !== "phone") return null;
  if (/iPhone|iPod/.test(userAgent)) return "ios";

  return /Android/.test(userAgent) ? "android" : null;
}

/** The link that opens a server page in the app. Android's is an intent whose fallback is the page
 * itself, so a phone without the app stays where it is. */
export function appLinkOf(phone: "android" | "ios", page: URL): string {
  const target = appTarget(page.pathname, page.origin);

  return phone === "ios"
    ? `${APP_SCHEME}://${target}`
    : `intent://${target}#Intent;scheme=${APP_SCHEME};package=${ANDROID_PACKAGE};` +
        `S.browser_fallback_url=${encodeURIComponent(page.href)};end`;
}
