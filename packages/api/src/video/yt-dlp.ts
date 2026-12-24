import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { decode } from "html-entities";

import type { SiteAuthTokenDecryptedDto } from "@norish/shared/contracts/dto/site-auth-tokens";
import { SERVER_CONFIG } from "@norish/config/env-config-server";
import {
  getMaxVideoFileSize,
  getVideoConfig,
} from "@norish/shared-server/config/server-config-loader";
import { childEnv } from "@norish/shared-server/lib/child-env";
import { signalProcessGroup } from "@norish/shared-server/lib/signal-process-group";
import { videoLogger as log } from "@norish/shared-server/logger";
import { getFfmpegPath } from "@norish/shared-server/media/ffmpeg";
import { runFfmpeg } from "@norish/shared-server/media/storage";
import {
  TRANSCRIPTION_AUDIO_FORMAT,
  TRANSCRIPTION_AUDIO_QUALITY,
} from "@norish/shared-server/media/transcription-audio";

import type { VideoMetadata, VideoStream } from "./types";
import { MediaUnavailableError } from "./errors";

/** A file name no other download picks, under `prefix`. */
function uniqueName(prefix: string): string {
  return `${prefix}-${Date.now()}-${randomUUID()}`;
}

/** What the binary is called on disk — not what the release calls it. */
const ytDlpFilename = process.platform === "win32" ? "yt-dlp.exe" : "yt-dlp";

/**
 * The release asset named plain `yt-dlp`: a Python zipapp behind a
 * `#!/usr/bin/env python3` line rather than a program that runs on its own.
 * Only ever the right choice where no self-contained build exists.
 */
const ZIPAPP_ASSET = "yt-dlp";

/**
 * The release asset to fetch for a given host.
 *
 * yt-dlp publishes self-contained builds that carry their own certificates
 * and need no Python at all. The zipapp instead borrows whichever interpreter
 * the machine happens to put first on PATH and inherits that interpreter's
 * TLS trust with it — a Python with no CA bundle (a python.org install whose
 * `Install Certificates.command` was never run is the common one) turns every
 * fetch into CERTIFICATE_VERIFY_FAILED, on sites that work fine from any
 * other program on the same machine. The image runs yt-dlp on its own Python,
 * with certifi's bundle (docker/Dockerfile).
 *
 * Pure, so every branch is testable from one machine.
 */
export function ytDlpAssetFor(platform: string, arch: string, libc: "glibc" | "musl"): string {
  if (platform === "win32") {
    if (arch === "arm64") return "yt-dlp_arm64.exe";
    if (arch === "ia32") return "yt-dlp_x86.exe";

    return "yt-dlp.exe";
  }

  // One universal2 build covers both Apple silicon and Intel.
  if (platform === "darwin") return "yt-dlp_macos";

  if (platform === "linux") {
    if (arch === "x64") return libc === "musl" ? "yt-dlp_musllinux" : "yt-dlp_linux";
    if (arch === "arm64") {
      return libc === "musl" ? "yt-dlp_musllinux_aarch64" : "yt-dlp_linux_aarch64";
    }
  }

  // 32-bit ARM is published only as a zip, and the BSDs have no build at all.
  return ZIPAPP_ASSET;
}

/**
 * glibc or musl, read from Node's own report: `glibcVersionRuntime` is absent
 * on a musl build. Alpine is the case that matters — a glibc binary does not
 * start there.
 */
function hostLibc(): "glibc" | "musl" {
  if (process.platform !== "linux") return "glibc";

  const report = process.report?.getReport() as
    { header?: { glibcVersionRuntime?: string } } | undefined;

  return report?.header?.glibcVersionRuntime ? "glibc" : "musl";
}

function hostYtDlpAsset(): string {
  return ytDlpAssetFor(process.platform, process.arch, hostLibc());
}

export const DOWNLOAD_VIDEO_FORMAT_SELECTOR =
  "best[vcodec^=avc1][ext=mp4]/bestvideo[vcodec^=avc1][ext=mp4]+bestaudio[ext=m4a]/bestvideo[vcodec^=avc1]+bestaudio[acodec^=mp4a]/best[ext=mp4]/best";

/**
 * Arguments for asking yt-dlp what it knows about a URL.
 *
 * Deliberately no `-f`. Reading a URL is not downloading it, and a format
 * selector can only ever make the read fail: `best` matches pre-merged formats
 * only, so a YouTube or TikTok video published as separate video and audio
 * streams - or one whose pre-merged entry is Premium-only - answers "Requested
 * format is not available" and the import dies before it reaches the download.
 * With no selector yt-dlp applies its own `bv*+ba/b` default, which matches
 * anything it can fetch, and `videoStreamOf` reads `formats[]` when the
 * top-level `vcodec` is absent. The download keeps its selector - see
 * DOWNLOAD_VIDEO_FORMAT_SELECTOR - because that one really is fetching bytes.
 */
export const METADATA_PROBE_ARGS = ["--dump-json"] as const;

/** A photo post has no formats, so yt-dlp answers for one only with this; other probes still fail fast. */
export const PHOTO_POST_PROBE_ARGS = ["--ignore-no-formats-error"] as const;

export const TRANSCRIPTION_AUDIO_FALLBACKS = [
  { format: TRANSCRIPTION_AUDIO_FORMAT, quality: TRANSCRIPTION_AUDIO_QUALITY },
  { format: "m4a", quality: TRANSCRIPTION_AUDIO_QUALITY },
  { format: "wav", quality: "0" },
] as const;

// In production (Docker), binary is pre-downloaded during build to /app/bin
// In development, download to the configured runtime bin directory on first use
const ytDlpPath = path.resolve(SERVER_CONFIG.YT_DLP_BIN_DIR, ytDlpFilename);
const outputDir = path.join(SERVER_CONFIG.UPLOADS_DIR, "video-temp");

/**
 * The command line for running yt-dlp on one URL.
 *
 * The URL comes from imported pages and pasted JSON-LD, so it goes last, behind
 * `--`: in front of the options, a value starting with `-` was read as one
 * (`--update-to=<repo>` swapped the binary, GHSA-732x-jh4x-wg8j). Anything but
 * an http(s) URL never reaches the binary.
 */
export function ytDlpArgs(url: string, options: readonly string[]): string[] {
  const protocol = URL.parse(url)?.protocol;

  if (protocol !== "http:" && protocol !== "https:") {
    throw new Error("Unsupported URL: yt-dlp only fetches http(s) URLs");
  }

  return [...options, "--", url];
}

/** Options whose value is a credential: a saved site header, a proxy URL that may hold a login. */
const CREDENTIAL_OPTIONS = new Set(["--add-header", "--proxy"]);

/** A header value shorter than this is masked only as its whole argument, as alone it is common text. */
const MASKED_VALUE_LENGTH = 8;

/** `text` with each credential argument in `args` masked, and a long header value on its own too. */
function withoutCredentials(text: string, args: readonly string[]): string {
  const credentials = args.filter((_, index) => CREDENTIAL_OPTIONS.has(args[index - 1] ?? ""));
  // yt-dlp may also quote a header's value alone.
  const values = args
    .filter((_, index) => args[index - 1] === "--add-header")
    .map((header) => header.slice(header.indexOf(":") + 1).trim())
    .filter((value) => value.length >= MASKED_VALUE_LENGTH);

  return [...credentials, ...values]
    .filter(Boolean)
    .reduce((masked, value) => masked.replaceAll(value, "[redacted]"), text);
}

/**
 * Why yt-dlp failed, from `message` and its stderr with every credential masked. Its stdout is left
 * out, as the info JSON there holds cookies, and so is Node's error, whose `cmd` is the command line.
 */
function ytDlpFailure(message: string, stderr: string, args: readonly string[]): Error {
  const details = stderr.trim() ? `${message}\n\nStderr:\n${stderr.trim()}` : message;

  return new Error(withoutCredentials(details, args));
}

/**
 * Longest one yt-dlp run may take. A download at the default 100 MB limit needs about three
 * minutes at 4 Mbit/s and ten at 1.4 Mbit/s, with the metadata probe and a merge on top.
 */
export const YT_DLP_TIMEOUT_MS = 10 * 60 * 1000;

/** A run that was stopped for passing a limit, as opposed to one yt-dlp itself failed. */
export class YtDlpLimitError extends Error {}

/** How often a run's files are measured against the video size limit. */
const SIZE_CHECK_INTERVAL_MS = 500;

export interface SizeGuard {
  /** Files in `cwd` that start with this belong to the run. */
  prefix: string;
  maxBytes: number;
}

// The largest file, not the sum: a merge briefly holds every stream beside the output.
async function largestFileOnDisk(dir: string, prefix: string): Promise<number> {
  const files = await fs.readdir(dir).catch(() => []);
  const sizes = await Promise.all(
    files
      .filter((f) => f.startsWith(prefix))
      .map((f) =>
        fs.stat(path.join(dir, f)).then(
          (stats) => stats.size,
          () => 0
        )
      )
  );

  return Math.max(0, ...sizes);
}

export function execYtDlp(
  url: string,
  options: string[],
  cwd?: string,
  timeoutMs = YT_DLP_TIMEOUT_MS,
  sizeGuard?: SizeGuard,
  input?: string
): Promise<string> {
  // YouTube's signatures need a JavaScript runtime, and yt-dlp looks only for Deno by itself.
  const args = ytDlpArgs(url, ["--js-runtimes", `node:${process.execPath}`, ...options]);
  // --dump-json prints a whole info dict per media entry, so a long playlist
  // answers with several megabytes on stdout.
  const maxBuffer = 64 * 1024 * 1024;

  return new Promise((resolve, reject) => {
    // Own process group (execFile cannot do this), so a limit can end the children too.
    const child = spawn(ytDlpPath, args, {
      cwd,
      windowsHide: true,
      env: childEnv(),
      detached: process.platform !== "win32",
    });
    let stdout = "";
    let stderr = "";
    let reason: string | undefined;
    const stop = (why: string) => {
      reason ??= why;
      signalProcessGroup(child, "SIGKILL");
    };
    const fail = (message: string) => reject(ytDlpFailure(message, stderr, args));
    const timer = setTimeout(
      () => stop(`yt-dlp timed out after ${Math.round(timeoutMs / 1000)}s`),
      timeoutMs
    );
    const sizeReason = sizeGuard
      ? `yt-dlp download passed the size limit of ${sizeGuard.maxBytes} bytes`
      : "";
    const overSize = async () =>
      !!sizeGuard && (await largestFileOnDisk(cwd ?? ".", sizeGuard.prefix)) > sizeGuard.maxBytes;
    const watcher = sizeGuard
      ? setInterval(() => {
          void overSize().then((over) => over && stop(sizeReason));
        }, SIZE_CHECK_INTERVAL_MS)
      : undefined;
    const done = () => {
      clearTimeout(timer);
      clearInterval(watcher);
    };
    const collect = (chunk: string, current: string) => {
      if (reason) return current;

      const next = current + chunk;

      if (next.length > maxBuffer) {
        stop(`yt-dlp output passed the bound of ${maxBuffer} bytes`);

        return current;
      }

      return next;
    };

    // A run can end before it has read its input; its exit code says why.
    child.stdin.on("error", () => {}).end(input);
    child.stdout.setEncoding("utf8").on("data", (chunk: string) => {
      stdout = collect(chunk, stdout);
    });
    child.stderr.setEncoding("utf8").on("data", (chunk: string) => {
      stderr = collect(chunk, stderr);
    });
    child.once("error", (error) => {
      done();
      fail(error.message);
    });
    child.once("close", async (code, signal) => {
      done();

      // A download can pass the size limit after the last poll.
      if (!reason && code === 0 && (await overSize())) reason = sizeReason;

      if (reason) {
        reject(new YtDlpLimitError(reason));
      } else if (code === 0) {
        resolve(stdout);
      } else {
        fail(`Command failed: yt-dlp exited with ${signal ?? `code ${code}`}`);
      }
    });
  });
}

/**
 * yt-dlp's size cap, plus a guard for the downloads it cannot bound: it skips the check when the
 * site reports no length. It can also skip a too-large file and exit 0, so callers check the file.
 */
async function sizeLimit(prefix: string): Promise<{ args: string[]; guard: SizeGuard }> {
  const maxBytes = await getMaxVideoFileSize();

  return { args: ["--max-filesize", String(maxBytes)], guard: { prefix, maxBytes } };
}

/**
 * Runs yt-dlp in the temp folder on what the probe already read, so the page is not extracted
 * again. When that fails, as on an expired media URL, the page itself gets the time that is left.
 */
async function runInTempDir(
  url: string,
  options: string[],
  prefix: string,
  info?: YtDlpInfo,
  guard?: SizeGuard
): Promise<void> {
  const deadline = Date.now() + YT_DLP_TIMEOUT_MS;

  if (info) {
    // Without `webpage_url` yt-dlp cannot go back to the page by itself, for every video on it.
    const json = JSON.stringify({ ...info, webpage_url: undefined });

    try {
      // Over stdin, as the info holds the site's cookies.
      const fromInfo = [...options, "--load-info-json", "-"];

      await execYtDlp(url, fromInfo, outputDir, undefined, guard, json);

      return;
    } catch (error) {
      if (error instanceof YtDlpLimitError) throw error;

      log.warn({ url, err: error }, "yt-dlp could not use the probed info, reading the page again");
      await removeLeftovers(prefix);
    }
  }

  await execYtDlp(url, options, outputDir, deadline - Date.now(), guard);
}

/** What every download is given: which video of the page it is, the site's sign-in and the proxy. */
async function sharedArgs(auth: { args: string[] } | null, info?: YtDlpInfo): Promise<string[]> {
  return [
    ...(info?.playlist_index ? ["--playlist-items", String(info.playlist_index)] : []),
    ...(auth?.args ?? []),
    ...(await getProxyArgs()),
  ];
}

/** Removes every file a download left under `prefix`, partial pieces included. */
async function removeLeftovers(prefix: string): Promise<void> {
  const files = await fs.readdir(outputDir).catch(() => []);

  await Promise.all(
    files
      .filter((f) => f.startsWith(prefix))
      .map((f) => fs.unlink(path.join(outputDir, f)).catch(() => {}))
  );
}

/**
 * Restate a failed download as "the media could not be had", keeping the
 * operator-facing wording yt-dlp's own diagnostics earned.
 */
function asMediaUnavailable(error: unknown): MediaUnavailableError {
  const message = error instanceof Error ? error.message : "";

  if (message.includes("Unsupported URL")) {
    return new MediaUnavailableError("Video platform not supported or URL is invalid.", {
      cause: error,
    });
  }
  if (message.includes("Video unavailable") || message.includes("private")) {
    return new MediaUnavailableError("Video is unavailable or private.", { cause: error });
  }
  if (message.includes("HTTP Error 429")) {
    return new MediaUnavailableError("Rate limited by video platform. Please try again later.", {
      cause: error,
    });
  }

  return new MediaUnavailableError(`Failed to download video: ${message || "Unknown error"}`, {
    cause: error,
  });
}

async function getProxyArgs(): Promise<string[]> {
  const videoConfig = await getVideoConfig();
  const proxy = videoConfig?.ytDlpProxy || SERVER_CONFIG.YT_DLP_PROXY;

  return proxy ? ["--proxy", proxy] : [];
}

/**
 * Fetch a yt-dlp release binary from GitHub into `targetPath`.
 *
 * Only a development server gets here - production ships the binary in the
 * image. The bytes land in a sibling temp file and are renamed into place, so
 * an interrupted download cannot leave a half-written binary for the next boot
 * to find and trust.
 */
async function downloadYtDlpBinary(targetPath: string, version: string): Promise<void> {
  const releasePath =
    version === "latest" ? "releases/latest/download" : `releases/download/${version}`;
  const asset = hostYtDlpAsset();
  const url = `https://github.com/yt-dlp/yt-dlp/${releasePath}/${asset}`;

  if (asset === ZIPAPP_ASSET) {
    log.warn(
      { platform: process.platform, arch: process.arch },
      "No self-contained yt-dlp build for this platform; falling back to the Python zipapp, which needs a python3 that has a CA bundle"
    );
  }

  log.debug({ url, targetPath, asset }, "Downloading yt-dlp binary");

  const response = await fetch(url);

  if (!response.ok) {
    throw new Error(`GitHub answered ${response.status} ${response.statusText} for ${url}`);
  }

  const tempPath = `${targetPath}.download`;

  try {
    await fs.writeFile(tempPath, new Uint8Array(await response.arrayBuffer()));
    await fs.rename(tempPath, targetPath);
  } catch (error) {
    await fs.unlink(tempPath).catch(() => {});

    throw error;
  }
}

export async function ensureYtDlpBinary(): Promise<void> {
  log.debug({ ytDlpPath }, "Checking for binary");
  await fs.mkdir(path.dirname(ytDlpPath), { recursive: true });

  const present = await fs
    .access(ytDlpPath)
    .then(() => true)
    .catch(() => false);

  if (present) {
    log.debug({ ytDlpPath }, "Binary found");

    return;
  }

  log.error({ ytDlpPath }, "Binary NOT found");
  if (process.env.NODE_ENV === "production") {
    throw new Error(
      `yt-dlp binary not found at ${ytDlpPath}. It should be pre-downloaded during Docker build.`
    );
  }

  try {
    const ytDlpVersion = SERVER_CONFIG.YT_DLP_VERSION;

    await downloadYtDlpBinary(ytDlpPath, ytDlpVersion);

    if (process.platform !== "win32") {
      await fs.chmod(ytDlpPath, 0o700);
    }
  } catch (downloadError) {
    log.error({ err: downloadError, ytDlpPath }, "Could not download the yt-dlp binary");

    throw new Error("Failed to download yt-dlp binary. Video processing is unavailable.", {
      cause: downloadError,
    });
  }
}

/**
 * Build additional yt-dlp args for auth tokens.
 * Header tokens become --add-header flags.
 * Cookie tokens, and each cookie of a `Cookie` header, are written to a temporary Netscape cookie
 * file and referenced via --cookies: yt-dlp would tie that header to the link's own host.
 * Returns the extra args and a cleanup function for the temp cookie file.
 */
export async function buildAuthArgs(
  tokens: SiteAuthTokenDecryptedDto[],
  url: string
): Promise<{ args: string[]; cleanup: () => Promise<void> }> {
  const args: string[] = [];
  let cookieFilePath: string | null = null;

  const parseHostname = (value: string): string => {
    try {
      return new URL(value).hostname;
    } catch {
      return value;
    }
  };

  const isIpAddress = (value: string): boolean =>
    /^(?:\d{1,3}\.){3}\d{1,3}$/.test(value) || value.includes(":");

  const toNetscapeDomain = (value: string): { domain: string; includeSubdomains: boolean } => {
    const normalized = parseHostname(value).trim().replace(/^\.+/, "").toLowerCase();

    if (!normalized || normalized === "localhost" || isIpAddress(normalized)) {
      return { domain: normalized || value, includeSubdomains: false };
    }

    return { domain: `.${normalized}`, includeSubdomains: true };
  };

  const isCookieHeader = (t: SiteAuthTokenDecryptedDto) =>
    t.type === "header" && t.name.trim().toLowerCase() === "cookie";
  const headerTokens = tokens.filter((t) => t.type === "header" && !isCookieHeader(t));

  for (const token of headerTokens) {
    args.push("--add-header", `${token.name}: ${token.value}`);
  }

  const cookieTokens = tokens.flatMap((token) => {
    if (!isCookieHeader(token)) return token.type === "cookie" ? [token] : [];

    return token.value.split(";").flatMap((pair) => {
      const [name = "", ...value] = pair.trim().split("=");

      return name ? [{ domain: token.domain, name, value: value.join("=") }] : [];
    });
  });

  if (cookieTokens.length > 0) {
    let fallbackDomain: string;
    let secureFlag = "FALSE";

    try {
      const parsedUrl = new URL(url);

      fallbackDomain = parsedUrl.hostname;
      secureFlag = parsedUrl.protocol === "https:" ? "TRUE" : "FALSE";
    } catch {
      fallbackDomain = url;
    }

    // Write Netscape cookie file format
    const lines = ["# Netscape HTTP Cookie File", "# https://curl.se/docs/http-cookies.html", ""];

    for (const token of cookieTokens) {
      const { domain, includeSubdomains } = toNetscapeDomain(token.domain || fallbackDomain);

      // Format: domain  flag  path  secure  expiry  name  value
      lines.push(
        `${domain}\t${includeSubdomains ? "TRUE" : "FALSE"}\t/\t${secureFlag}\t0\t${token.name}\t${token.value}`
      );
    }

    cookieFilePath = path.join(os.tmpdir(), `${uniqueName("norish-cookies")}.txt`);
    await fs.writeFile(cookieFilePath, lines.join("\n"), "utf-8");
    args.push("--cookies", cookieFilePath);
  }

  const cleanup = async () => {
    if (cookieFilePath) {
      await fs.unlink(cookieFilePath).catch(() => {});
    }
  };

  return { args, cleanup };
}

/** yt-dlp's info dict, typed for what this module reads. It holds cookies, so it is never logged. */
export type YtDlpInfo = {
  title?: string;
  description?: string;
  duration?: number | null;
  thumbnail?: string;
  uploader?: string;
  channel?: string;
  upload_date?: string;
  language?: string;
  vcodec?: string | null;
  ext?: string;
  formats?: { vcodec?: string | null; acodec?: string | null }[];
  entries?: YtDlpInfo[];
  /** Which video of a page with several this is, from 1. */
  playlist_index?: number | null;
};

/** What one probe learned: the metadata, and the chosen entry's info for the downloads after it. */
export interface VideoProbe {
  metadata: VideoMetadata;
  info: YtDlpInfo;
}

/** Extensions yt-dlp reports for the still images of a photo or carousel post. */
const IMAGE_EXTENSIONS = new Set(["jpg", "jpeg", "png", "webp", "heic", "gif"]);

/**
 * Ask yt-dlp for what it knows about a URL.
 *
 * `--dump-json` prints one info dict per media entry, so a playlist answers
 * with newline-delimited objects rather than a single document - both shapes
 * reach `toInfo`, which flattens them.
 */
async function fetchVideoInfo(url: string, options: string[]): Promise<unknown> {
  const stdout = await execYtDlp(url, [...options, ...METADATA_PROBE_ARGS]);

  try {
    return JSON.parse(stdout) as unknown;
  } catch {
    return stdout
      .split("\n")
      .map((line) => line.trim())
      .filter(Boolean)
      .map((line) => JSON.parse(line) as unknown);
  }
}

function toInfo(rawInfo: unknown): YtDlpInfo {
  if (Array.isArray(rawInfo)) return { entries: rawInfo as YtDlpInfo[] };

  return (rawInfo ?? {}) as YtDlpInfo;
}

/**
 * What an info dict says about a video stream.
 *
 * `"unknown"` is the normal answer for a playlist wrapper, which knows nothing
 * about the media it wraps.
 */
export function videoStreamOf(info: YtDlpInfo): VideoStream {
  if (typeof info.vcodec === "string") return info.vcodec === "none" ? "absent" : "present";

  // Only a photo-post probe gets an empty list back: yt-dlp found no formats at all.
  if (Array.isArray(info.formats) && info.formats.length === 0) return "absent";

  if (Array.isArray(info.formats)) {
    const known = info.formats.filter((format) => typeof format.vcodec === "string");

    if (known.length > 0) {
      return known.some((format) => format.vcodec !== "none") ? "present" : "absent";
    }
  }

  if (typeof info.ext === "string") {
    return IMAGE_EXTENSIONS.has(info.ext.toLowerCase()) ? "absent" : "present";
  }

  return "unknown";
}

/**
 * Collapse yt-dlp's answer to the entry that carries the media.
 *
 * The same reel comes back as the post itself, as a bare array, or wrapped in a
 * playlist, depending on the yt-dlp version and which extractor path ran - and
 * only the entry carries duration, uploader and thumbnail. Reading the wrapper
 * instead leaves a reel looking durationless and authorless, which downstream
 * mistook for an image post (#513). A carousel can mix stills and clips, so the
 * clip wins when there is one.
 */
export function selectMediaEntry(info: YtDlpInfo): YtDlpInfo {
  const entries = info.entries;

  if (!Array.isArray(entries) || entries.length === 0) return info;

  return entries.find((entry) => videoStreamOf(entry) === "present") ?? entries[0] ?? {};
}

export async function getVideoMetadata(
  url: string,
  tokens?: SiteAuthTokenDecryptedDto[],
  { photoPosts = false }: { photoPosts?: boolean } = {}
): Promise<VideoProbe> {
  await ensureYtDlpBinary();

  const auth = tokens?.length ? await buildAuthArgs(tokens, url) : null;

  try {
    const proxyArgs = await getProxyArgs();
    const rawInfo = await fetchVideoInfo(url, [
      ...(auth?.args ?? []),
      ...proxyArgs,
      ...(photoPosts ? PHOTO_POST_PROBE_ARGS : []),
    ]);
    const container = toInfo(rawInfo);
    const primary = selectMediaEntry(container);

    // Read the media entry first and the wrapper second: a playlist carries the
    // caption and title, but only the entry knows the duration and uploader.
    const pick = <K extends keyof YtDlpInfo>(key: K): YtDlpInfo[K] =>
      primary[key] ?? container[key];

    // The wrapper only gets a say when the entry had none.
    const entryStream = videoStreamOf(primary);
    const videoStream: VideoStream =
      entryStream === "unknown" ? videoStreamOf(container) : entryStream;

    const metadata: VideoMetadata = {
      title: pick("title") || "Untitled Video",
      description: pick("description") || "",
      duration: pick("duration") || 0,
      thumbnail: pick("thumbnail") || "",
      uploader: pick("uploader") || pick("channel") || undefined,
      uploadDate: pick("upload_date") || undefined,
      language: pick("language") || undefined,
      videoStream,
    };

    return { metadata, info: primary };
  } catch (error: unknown) {
    log.error({ err: error }, "Failed to get video metadata");

    const errorMessage = error instanceof Error ? error.message : "Unknown error";

    // Provide more specific error messages
    if (errorMessage.includes("Unsupported URL")) {
      throw new Error("Video platform not supported or URL is invalid.", { cause: error });
    }
    if (errorMessage.includes("Video unavailable") || errorMessage.includes("private")) {
      throw new Error("Video is unavailable or private.", { cause: error });
    }
    if (/Sign in to confirm you.re not a bot/.test(errorMessage)) {
      throw new Error(
        "YouTube takes this server for a bot. Add your YouTube cookies under Site authentication tokens, or set a proxy.",
        { cause: error }
      );
    }
    if (errorMessage.includes("Sign in to confirm")) {
      throw new Error("Video requires authentication or age verification.", { cause: error });
    }

    throw new Error(`Failed to fetch video information: ${errorMessage}`, { cause: error });
  } finally {
    await auth?.cleanup();
  }
}

/** The transcription audio of a video already on disk, in the temp folder. */
export async function extractAudio(videoPath: string): Promise<string> {
  const ffmpegPath = getFfmpegPath();

  if (!ffmpegPath) throw new Error("ffmpeg not found, cannot take the audio from the video");

  const audioPath = path.join(outputDir, `${uniqueName("audio")}.${TRANSCRIPTION_AUDIO_FORMAT}`);

  try {
    await runFfmpeg(
      ffmpegPath,
      ["-i", videoPath, "-vn", "-b:a", TRANSCRIPTION_AUDIO_QUALITY, audioPath],
      YT_DLP_TIMEOUT_MS
    );

    return audioPath;
  } catch (error) {
    await fs.rm(audioPath, { force: true });

    throw error;
  }
}

export async function downloadVideoAudio(
  url: string,
  tokens?: SiteAuthTokenDecryptedDto[],
  info?: YtDlpInfo
): Promise<string> {
  await ensureYtDlpBinary();
  await fs.mkdir(outputDir, { recursive: true });

  const outputBase = uniqueName("audio");

  const auth = tokens?.length ? await buildAuthArgs(tokens, url) : null;

  try {
    // Download video and extract compressed speech audio for transcription.
    const ffmpegBinary = getFfmpegPath();
    const ffmpegDir = ffmpegBinary ? path.dirname(ffmpegBinary) : undefined;

    log.debug({ ffmpegDir, ffmpegBinary }, "Using ffmpeg for audio extraction");
    const shared = await sharedArgs(auth, info);
    const limit = await sizeLimit(outputBase);

    let lastError: unknown = null;

    for (const [index, attempt] of TRANSCRIPTION_AUDIO_FALLBACKS.entries()) {
      const outputFilename = `${outputBase}.${attempt.format}`;
      const outputFile = path.join(outputDir, outputFilename);
      const args = [
        "-x", // Extract audio
        "--audio-format",
        attempt.format,
        "--audio-quality",
        attempt.quality,
        "-o",
        outputFilename, // Output file, relative to outputDir
        ...shared,
        ...limit.args,
      ];

      // Add ffmpeg location if available
      if (ffmpegDir) {
        args.push("--ffmpeg-location", ffmpegDir);
      }

      try {
        // Info that failed once is not tried again for the next format.
        await runInTempDir(url, args, outputBase, index === 0 ? info : undefined, limit.guard);

        const stats = await fs.stat(outputFile);

        log.info(
          { outputFile, size: stats.size, audioFormat: attempt.format, attempt: index + 1 },
          "Audio extracted for transcription"
        );

        return outputFile;
      } catch (error: unknown) {
        // Another format would only spend another full limit.
        if (error instanceof YtDlpLimitError) throw error;

        lastError = error;
        await fs.unlink(outputFile).catch(() => {});

        if (index < TRANSCRIPTION_AUDIO_FALLBACKS.length - 1) {
          const nextAttempt = TRANSCRIPTION_AUDIO_FALLBACKS[index + 1];

          log.warn(
            { err: error, audioFormat: attempt.format, nextFormat: nextAttempt?.format },
            "Audio extraction format failed, trying fallback"
          );
        }
      }
    }

    throw lastError instanceof Error ? lastError : new Error("Could not create audio file.");
  } catch (error: unknown) {
    log.error({ err: error }, "Failed to download video audio");

    await removeLeftovers(outputBase);

    throw asMediaUnavailable(error);
  } finally {
    await auth?.cleanup();
  }
}

/** Refuses a video longer than the configured maximum; 0 is a length the site did not give. */
export async function validateVideoLength(duration: number): Promise<void> {
  const videoConfig = await getVideoConfig();
  const maxLength = videoConfig?.maxLengthSeconds ?? SERVER_CONFIG.VIDEO_MAX_LENGTH_SECONDS;

  if (duration > maxLength) {
    const actualMinutes = Math.floor(duration / 60);
    const actualSeconds = duration % 60;
    const maxMinutes = Math.floor(maxLength / 60);
    const maxSeconds = maxLength % 60;

    const maxTime = `${maxMinutes}:${maxSeconds.toString().padStart(2, "0")}`;
    const actualTime = `${actualMinutes}:${actualSeconds.toString().padStart(2, "0")}`;

    throw new MediaUnavailableError(
      `Video exceeds maximum length of ${maxTime} (actual: ${actualTime})`
    );
  }
}

/**
 * Download auto-generated captions/subtitles for a video.
 * Returns the path to the VTT file if available, null otherwise.
 *
 * @param subLang - BCP-47 language code to download subtitles for (e.g. "en", "es").
 *   Pass the `language` from the video's metadata to avoid an extra network call.
 *   Defaults to "en" if omitted.
 */
export async function downloadCaptions(
  url: string,
  tokens?: SiteAuthTokenDecryptedDto[],
  subLang?: string,
  info?: YtDlpInfo
): Promise<string | null> {
  await ensureYtDlpBinary();
  await fs.mkdir(outputDir, { recursive: true });

  const outputTemplate = uniqueName("caption");

  const auth = tokens?.length ? await buildAuthArgs(tokens, url) : null;

  const resolvedSubLang = subLang ?? "en";

  log.debug({ subLang, resolvedSubLang, url }, "Using language for subtitle download");

  try {
    const args = [
      "--write-auto-sub", // Download auto-generated subtitles
      "--skip-download", // Don't download the video itself
      "--sub-langs",
      resolvedSubLang, // Use detected original language (fixes yt-dlp#13831)
      "--convert-subs",
      "vtt", // Convert to VTT format
      "-o",
      outputTemplate,
      ...(await sharedArgs(auth, info)),
    ];

    await runInTempDir(url, args, outputTemplate, info);

    // Find the downloaded VTT file (yt-dlp adds language suffix)
    const files = await fs.readdir(outputDir);
    const captionFile = files.find((f) => f.startsWith(outputTemplate) && f.endsWith(".vtt"));

    if (captionFile) {
      const filePath = path.join(outputDir, captionFile);

      log.info({ filePath }, "Captions downloaded successfully");

      return filePath;
    }

    log.debug({ url }, "No captions found for video");

    return null;
  } catch (error: unknown) {
    // Captions not available is not an error - just means we'll use audio transcription
    log.debug({ url, err: error }, "Could not download captions (may not be available)");
    await removeLeftovers(outputTemplate);

    return null;
  } finally {
    await auth?.cleanup();
  }
}

/**
 * Parse VTT caption file and extract plain text content.
 * Removes timestamps, cue identifiers, and formatting tags.
 */
export async function parseVttFile(filePath: string): Promise<string> {
  const content = await fs.readFile(filePath, "utf-8");

  return parseVttContent(content);
}

/** VTT tags removed until none is left, so a nested one (`<<b>b>`) leaves no tag behind. */
function stripTags(text: string): string {
  let stripped = text;
  let previous: string;

  do {
    previous = stripped;
    stripped = stripped.replace(/<[^<>]+>/g, "");
  } while (stripped !== previous);

  return stripped;
}

/**
 * Parse VTT content string and extract plain text.
 */
export function parseVttContent(content: string): string {
  const lines = content.split("\n");
  const textLines: string[] = [];
  let inCue = false;

  for (const line of lines) {
    const trimmed = line.trim();

    // Skip WEBVTT header and empty lines
    if (trimmed === "WEBVTT" || trimmed === "") {
      inCue = false;
      continue;
    }

    // Skip timestamp lines (e.g., "00:00:00.000 --> 00:00:05.000")
    if (trimmed.includes("-->")) {
      inCue = true;
      continue;
    }

    // Skip cue identifiers (numeric or named)
    if (/^\d+$/.test(trimmed) || /^[a-zA-Z0-9-_]+$/.test(trimmed)) {
      continue;
    }

    // If we're in a cue, this is caption text
    if (inCue) {
      // Remove VTT formatting tags like <c>, </c>, <b>, etc.
      const cleanText = decode(stripTags(trimmed))
        .replace(/\u00a0/g, " ") // Non-breaking spaces
        .trim();

      if (cleanText && !textLines.includes(cleanText)) {
        textLines.push(cleanText);
      }
    }
  }

  return textLines.join(" ");
}

export interface DownloadedVideo {
  /** Path to the downloaded video file */
  filePath: string;
  /** Original extension from yt-dlp */
  extension: string;
}

/**
 * Download video file from URL using yt-dlp.
 * Returns the path to the downloaded file in a temp directory.
 * The caller is responsible for cleanup.
 */
export async function downloadVideo(
  url: string,
  tokens?: SiteAuthTokenDecryptedDto[],
  info?: YtDlpInfo
): Promise<DownloadedVideo> {
  await ensureYtDlpBinary();
  await fs.mkdir(outputDir, { recursive: true });

  const basePattern = uniqueName("video");
  // Use a template that yt-dlp will fill in with the actual extension
  const outputTemplate = `${basePattern}.%(ext)s`;

  const auth = tokens?.length ? await buildAuthArgs(tokens, url) : null;

  try {
    const ffmpegBinary = getFfmpegPath();
    const ffmpegDir = ffmpegBinary ? path.dirname(ffmpegBinary) : undefined;

    log.debug({ ffmpegDir, ffmpegBinary }, "Using ffmpeg for video download");

    const limit = await sizeLimit(basePattern);
    const args = [
      "-o",
      outputTemplate,
      // Prefer progressive MP4 first, then H.264 MP4 DASH, then generic MP4
      "-f",
      DOWNLOAD_VIDEO_FORMAT_SELECTOR,
      ...(await sharedArgs(auth, info)),
      ...limit.args,
    ];

    // Add ffmpeg location if available
    if (ffmpegDir) {
      args.push("--ffmpeg-location", ffmpegDir);
    }

    await runInTempDir(url, args, basePattern, info, limit.guard);

    // The final file is `<name>.<ext>`; `<name>.f137.mp4` is one stream and `.part` is unfinished.
    const files = await fs.readdir(outputDir);
    const downloadedFile = files.find(
      (f) => f.startsWith(`${basePattern}.`) && !f.slice(basePattern.length + 1).includes(".")
    );

    if (!downloadedFile) {
      throw new Error("Video file not found after download");
    }

    const filePath = path.join(outputDir, downloadedFile);
    const extension = path.extname(downloadedFile).toLowerCase();

    // Verify file exists and has content
    const stats = await fs.stat(filePath);

    if (stats.size === 0) {
      await fs.unlink(filePath).catch(() => {});
      throw new Error("Downloaded video file is empty");
    }

    log.info({ filePath, extension, size: stats.size }, "Video downloaded successfully");

    return { filePath, extension };
  } catch (error: unknown) {
    log.error({ err: error }, "Failed to download video");
    await removeLeftovers(basePattern);

    throw asMediaUnavailable(error);
  } finally {
    await auth?.cleanup();
  }
}

export { getFfmpegPath };
