/**
 * A recipe's YouTube video is stored as its 11-character video id (ADR-0046);
 * these helpers turn what a cook pastes into that id and the id back into the
 * addresses the apps show it at.
 */

export const YOUTUBE_VIDEO_ID_RE = /^[A-Za-z0-9_-]{11}$/;

const YOUTUBE_HOSTS = new Set([
  "youtube.com",
  "www.youtube.com",
  "m.youtube.com",
  "music.youtube.com",
  "youtube-nocookie.com",
  "www.youtube-nocookie.com",
]);

const PATH_PREFIXES = ["embed", "shorts", "live", "v", "e"];

function asId(candidate: string | null | undefined): string | null {
  return candidate && YOUTUBE_VIDEO_ID_RE.test(candidate) ? candidate : null;
}

/**
 * The video id in a YouTube link or a bare id, or `null` when the input names
 * no single video (a channel, a playlist alone, another site, or junk).
 */
export function parseYouTubeVideoId(input: string | null | undefined): string | null {
  const trimmed = input?.trim();

  if (!trimmed) return null;

  if (YOUTUBE_VIDEO_ID_RE.test(trimmed)) return trimmed;

  let url: URL;

  try {
    url = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`);
  } catch {
    return null;
  }

  if (url.protocol !== "https:" && url.protocol !== "http:") return null;

  const host = url.hostname.toLowerCase();
  const segments = url.pathname.split("/").filter(Boolean);

  if (host === "youtu.be" || host === "www.youtu.be") {
    return asId(segments[0]);
  }

  if (!YOUTUBE_HOSTS.has(host)) return null;

  if (segments[0] === "watch") {
    return asId(url.searchParams.get("v"));
  }

  if (segments.length >= 2 && PATH_PREFIXES.includes(segments[0]!)) {
    return asId(segments[1]);
  }

  return null;
}

/** The privacy-enhanced player, started only once the reader asks for it. */
export function youtubeEmbedUrl(videoId: string): string {
  const params = new URLSearchParams({ autoplay: "1", playsinline: "1", rel: "0" });

  return `https://www.youtube-nocookie.com/embed/${encodeURIComponent(videoId)}?${params.toString()}`;
}

/** The video's page, for opening it in YouTube itself. */
export function youtubeWatchUrl(videoId: string): string {
  return `https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}`;
}

/**
 * The stills for a video, best first. `large` is the 16:9 still YouTube makes for an HD upload;
 * `fallback` exists for every video but is 4:3, with black bars across a widescreen one. Where
 * there is no `large`, YouTube answers with a 120x90 placeholder (some browsers draw it rather
 * than failing), so a still that narrow means "use the fallback".
 */
export function youtubeThumbnailUrls(videoId: string): { large: string; fallback: string } {
  const base = `https://i.ytimg.com/vi/${encodeURIComponent(videoId)}`;

  return { large: `${base}/maxresdefault.jpg`, fallback: `${base}/hqdefault.jpg` };
}

/** Whether a loaded still is YouTube's placeholder for a missing size rather than the video's. */
export function isYouTubePlaceholderStill(width: number): boolean {
  return width > 0 && width <= 120;
}
