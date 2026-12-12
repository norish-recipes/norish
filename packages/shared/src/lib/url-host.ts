/** A URL's hostname without `www.`, or the string itself when it will not parse. */
export function urlHost(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}
