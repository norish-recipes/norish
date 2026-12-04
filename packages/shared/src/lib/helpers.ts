import { decode } from "html-entities";
import { jsonrepair } from "jsonrepair";

import type { FullRecipeInsertDTO } from "@norish/shared/contracts/dto/recipe";
import { entryFold } from "@norish/shared/lib/fold-name";
import { httpUrlSchema } from "@norish/shared/lib/schema";

/** A span holding no bracket of its own kind, per set of bracket kinds stripped. */
const INNERMOST_BRACKETED = {
  roundOrSquare: /\([^()]*\)|\[[^[\]]*\]/g,
  roundSquareOrCurly: /\([^()]*\)|\[[^[\]]*\]|\{[^{}]*\}/g,
} as const;

/**
 * The text with every bracketed span of `kinds` replaced by a space, brackets
 * inside brackets included. Each pass peels one level off the innermost
 * spans; a bracket that never closes stays.
 */
// ponytail: one pass per nesting level, fine for names; a depth scanner if long nested text ever comes through
export function stripBracketed(
  text: string,
  kinds: keyof typeof INNERMOST_BRACKETED = "roundOrSquare"
): string {
  let previous: string;

  do {
    previous = text;
    text = text.replace(INNERMOST_BRACKETED[kinds], " ");
  } while (text !== previous);

  return text;
}

export function stripHtmlTags(input: string): string {
  // 1. Remove HTML tags first (replace with space to preserve word boundaries)
  const withoutTags = input.replace(/<[^<>]*>/g, " ");

  // 2. Decode HTML entities
  const decoded = decode(withoutTags);

  // 3. Normalize whitespace (collapse multiple spaces, newlines, tabs)
  const normalized = decoded.replace(/\s+/g, " ");

  // 4. Trim leading/trailing whitespace
  const trimmed = normalized.trim();

  // 5. Remove space before closing punctuation at end (including Unicode quotes)
  const cleaned = trimmed.replace(/(?<!\s)\s+(["\u201D\u201C\u2019\u2018'»\]\)]+)$/g, "$1");

  return cleaned;
}

export const parseJsonWithRepair = (input: string): any | null => {
  try {
    const parsed = JSON.parse(input.trim());

    return Array.isArray(parsed) ? parsed : [parsed];
  } catch {
    const repaired = jsonrepair(input.trim());
    const reapairedParse = JSON.parse(repaired);

    if (reapairedParse) return reapairedParse;

    return [];
  }
};

export const parseIsoDuration = (iso: string): number | undefined => {
  const m = /PT(?:(\d+)H)?(?:(\d+)M)?/i.exec(iso || "");

  if (!m) return undefined;

  const hours = m[1] ? parseInt(m[1]) : 0;
  const minutes = m[2] ? parseInt(m[2]) : 0;

  return hours * 60 + minutes;
};

/**
 * Format milliseconds as a timer display string (e.g. "5:03" or "1:02:30").
 */
export function formatTimerMs(ms: number): string {
  const totalSeconds = Math.ceil(ms / 1000);
  const h = Math.floor(totalSeconds / 3600);
  const m = Math.floor((totalSeconds % 3600) / 60);
  const s = totalSeconds % 60;

  if (h > 0) {
    return `${h}:${m.toString().padStart(2, "0")}:${s.toString().padStart(2, "0")}`;
  }

  return `${m}:${s.toString().padStart(2, "0")}`;
}

export const formatMinutesHM = (mins?: number): string | undefined => {
  if (mins == null || mins < 0) return undefined;
  if (mins < 60) return `${mins}m`;

  const h = Math.floor(mins / 60);
  const m = mins % 60;

  return `${h}:${m.toString().padStart(2, "0")}h`;
};

export function hasRecipeNameIngredientsAndSteps(
  recipe: FullRecipeInsertDTO | null | undefined
): recipe is FullRecipeInsertDTO {
  return Boolean(
    recipe?.name?.trim() &&
    Array.isArray(recipe.recipeIngredients) &&
    recipe.recipeIngredients.length > 0 &&
    Array.isArray(recipe.steps) &&
    recipe.steps.length > 0
  );
}

export function hasRecipeName(
  recipe: FullRecipeInsertDTO | null | undefined
): recipe is FullRecipeInsertDTO {
  return Boolean(recipe?.name?.trim());
}

/** An extracted recipe may validly have no steps (#646). */
export function hasSteps(recipe: FullRecipeInsertDTO): boolean {
  return (recipe.steps?.length ?? 0) > 0;
}

export const debounce = <F extends (...args: any[]) => any>(func: F, waitFor: number = 300) => {
  let timeout: ReturnType<typeof setTimeout> | null = null;

  const debounced = (...args: Parameters<F>) => {
    if (timeout) clearTimeout(timeout);
    timeout = setTimeout(() => {
      timeout = null;
      func(...args);
    }, waitFor);
  };

  (debounced as typeof debounced & { cancel: () => void }).cancel = () => {
    if (timeout) {
      clearTimeout(timeout);
      timeout = null;
    }
  };

  return debounced as typeof debounced & { cancel: () => void };
};

export function isUrl(str: string): boolean {
  return httpUrlSchema.safeParse(str).success;
}

/**
 * Hostnames whose URLs import as videos. A matching URL skips structural
 * webpage parsing entirely, so the list holds platforms where a shared recipe
 * link is (near-)always a video post — not sites that merely host some video.
 */
const VIDEO_PLATFORM_HOSTS = [
  // YouTube
  "youtube.com",
  "youtu.be",
  // Instagram
  "instagram.com",
  // TikTok — the vm./vt. share links are subdomains
  "tiktok.com",
  // Facebook
  "facebook.com",
  "fb.watch",
  // Pinterest — pin.it is the app's share link; regional domains still serve pins
  "pinterest.com",
  "pin.it",
  "pinterest.at",
  "pinterest.ca",
  "pinterest.ch",
  "pinterest.co.kr",
  "pinterest.co.uk",
  "pinterest.com.au",
  "pinterest.com.mx",
  "pinterest.de",
  "pinterest.dk",
  "pinterest.es",
  "pinterest.fr",
  "pinterest.ie",
  "pinterest.it",
  "pinterest.jp",
  "pinterest.nl",
  "pinterest.nz",
  "pinterest.pt",
  "pinterest.se",
  // X
  "x.com",
  "twitter.com",
  // Threads
  "threads.com",
  "threads.net",
  // Snapchat
  "snapchat.com",
  // Vimeo
  "vimeo.com",
  // Dailymotion
  "dailymotion.com",
  "dai.ly",
  // Douyin
  "douyin.com",
  // Bilibili
  "bilibili.com",
  "b23.tv",
  // RedNote / Xiaohongshu
  "xiaohongshu.com",
  "xhslink.com",
];

/**
 * Check if a URL points to a supported video platform.
 *
 * Hosts match exactly or at a dot boundary (`vm.tiktok.com`, not
 * `mytiktok.com`), so a hostname merely containing a platform name is never
 * routed into the video pipeline.
 */
export function isVideoUrl(str: string): boolean {
  return isUrl(str) && isOnDomain(str, ...VIDEO_PLATFORM_HOSTS);
}

/**
 * Whether `hostname` is `domain` or a subdomain of it, matched at a dot boundary. A domain without
 * a dot is a bare word or a top-level domain (`shop`), and no host is on it.
 */
export function isHostOnDomain(hostname: string, domain: string): boolean {
  return domain.includes(".") && (hostname === domain || hostname.endsWith(`.${domain}`));
}

/** Whether the URL's host is one of `domains` or a subdomain of one (`instagram.com.example.net` is neither). */
export function isOnDomain(url: string, ...domains: string[]): boolean {
  const hostname = URL.parse(url)?.hostname.toLowerCase();

  return !!hostname && domains.some((domain) => isHostOnDomain(hostname, domain));
}

export const toArr = (v: any) => (Array.isArray(v) ? v : []);

export function startOfMonth(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), 1);
}

export function endOfMonth(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth() + 1, 0);
}

export function addMonths(date: Date, amount: number): Date {
  const d = new Date(date);

  d.setMonth(d.getMonth() + amount);

  return d;
}

export function eachDayOfInterval(start: Date, end: Date): Date[] {
  const days: Date[] = [];
  const cur = new Date(start);

  while (cur <= end) {
    days.push(new Date(cur));
    cur.setDate(cur.getDate() + 1);
  }

  return days;
}

/** `date`'s calendar day moved by `days`, at `hour` local time, so a daylight-saving change moves no hour. */
export function addDays(date: Date, days: number, hour = 0): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + days, hour);
}

export function dateKey(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");

  return `${y}-${m}-${day}`;
}

/** A `YYYY-MM-DD` key as local midnight on that day, the inverse of {@link dateKey}. */
export function parseDateKey(key: string): Date {
  return new Date(`${key}T00:00:00`);
}

/** The text without its trailing slashes, where they are not part of `//` (a bare `https://` keeps both). */
export function withoutTrailingSlashes(text: string): string {
  return text.replace(/(?<!\/)\/+$/, "");
}

/**
 * Normalize URL for consistent deduplication.
 * Removes trailing slashes, normalizes protocol, and strips tracking params.
 */
export function normalizeUrl(url: string): string {
  try {
    const parsed = new URL(url);

    // Remove trailing slash from pathname
    parsed.pathname = withoutTrailingSlashes(parsed.pathname);

    // Remove common tracking params
    parsed.searchParams.delete("utm_source");
    parsed.searchParams.delete("utm_medium");
    parsed.searchParams.delete("utm_campaign");
    parsed.searchParams.delete("ref");
    parsed.searchParams.delete("fbclid");

    return parsed.toString().toLowerCase();
  } catch {
    // If URL parsing fails, just lowercase and trim
    return url.toLowerCase().trim();
  }
}

/** The tags with a blank name dropped and each name, trimmed, kept once (case-insensitive) in its first place. */
export function dedupeTagsByName(tags: readonly ({ name?: string | null } | null | undefined)[]) {
  const seen = new Set<string>();
  const deduped: { name: string }[] = [];

  for (const tag of tags) {
    const name = tag?.name?.trim();

    if (!name || seen.has(name.toLowerCase())) continue;

    seen.add(name.toLowerCase());
    deduped.push({ name });
  }

  return deduped;
}

/** The tag names that don't repeat one of the recipe's stored Category names (any case). */
export function tagsBesideCategories(tags: readonly string[], categories: readonly string[]) {
  const named = new Set(categories.map((name) => name.toLowerCase()));

  return tags.filter((tag) => !named.has(tag.toLowerCase()));
}

/** The allergies lower-cased, for a case-insensitive lookup. */
export function allergenSet(allergies: readonly string[]): Set<string> {
  return new Set(allergies.map(entryFold));
}

/**
 * Sort tags with allergy priority - allergens first, then rest in original order.
 *
 * @param tags - Array of tag objects with a name property
 * @param allergies - Array of allergy tag names to prioritize
 * @returns Sorted array of tags (allergens first in original order, then non-allergens in original order)
 */
export function sortTagsWithAllergyPriority<T extends { name: string }>(
  tags: T[],
  allergies: string[]
): T[] {
  const allergySet = allergenSet(allergies);

  // Separate allergens and non-allergens while preserving original order
  const allergenTags: T[] = [];
  const nonAllergenTags: T[] = [];

  for (const tag of tags) {
    if (allergySet.has(entryFold(tag.name))) {
      allergenTags.push(tag);
    } else {
      nonAllergenTags.push(tag);
    }
  }

  // Allergens first, then non-allergens - both in their original order
  return [...allergenTags, ...nonAllergenTags];
}

/** Whether a Tag is one of the allergies of `allergenSet`, matched on the folded name (ADR-0043). */
export function isAllergenTag(tagName: string, allergySet: ReadonlySet<string>): boolean {
  return allergySet.has(entryFold(tagName));
}

/** The allergy set of a reader without allergies, one shared instance so it never changes. */
export const NO_ALLERGIES: ReadonlySet<string> = new Set();

/**
 * Get the Monday (ISO week start) of the week containing the provided date.
 *
 * Note: Sunday is treated as the last day of the week and will return the
 * previous Monday.
 */
export function getWeekStart(date: Date): Date {
  const d = new Date(date);
  const day = d.getDay();
  const daysSinceMonday = day === 0 ? 6 : day - 1;

  d.setDate(d.getDate() - daysSinceMonday);

  return d;
}

/**
 * Get the Sunday (ISO week end) of the week containing the provided date.
 */
export function getWeekEnd(date: Date): Date {
  const start = getWeekStart(date);
  const end = new Date(start);

  end.setDate(end.getDate() + 6);

  return end;
}

/**
 * Get all 7 days (Mon-Sun) for the week containing the provided date.
 */
export function getWeekDays(date: Date): Date[] {
  const start = getWeekStart(date);
  const end = getWeekEnd(date);

  return eachDayOfInterval(start, end);
}

/**
 * Add (or subtract) a number of weeks from a date.
 */
export function addWeeks(date: Date, weeks: number): Date {
  const d = new Date(date);

  d.setDate(d.getDate() + weeks * 7);

  return d;
}

/** The first and last day of a calendar read, as date keys. */
export type CalendarRange = { startISO: string; endISO: string };

/**
 * The range a calendar opens on around `landOn`, the day a link opens it on, else around `today`
 * (`YYYY-MM-DD`), the reader's date by default.
 */
export function getInitialCalendarRange(
  mode: "desktop" | "mobile",
  today: string = dateKey(new Date()),
  landOn?: string
): CalendarRange {
  const now = parseDateKey(landOn ?? today);
  const [start, end] =
    mode === "desktop"
      ? [getWeekStart(now), getWeekEnd(now)]
      : [getWeekStart(addWeeks(now, -2)), getWeekEnd(addWeeks(now, 2))];

  return { startISO: dateKey(start), endISO: dateKey(end) };
}

export function buildAvatarFilename(
  userId: string,
  extension: string,
  timestamp = Date.now()
): string {
  return `${userId}-${timestamp}.${extension}`;
}

export function isAvatarFilenameForUser(filename: string, userId: string): boolean {
  return filename.startsWith(`${userId}.`) || filename.startsWith(`${userId}-`);
}

/**
 * Extract the filename from a `/avatars/<filename>` image path. External URLs
 * (OAuth profile pictures) and anything with nested segments yield null.
 */
export function avatarFilenameFromImagePath(image: string | null | undefined): string | null {
  if (!image || !image.startsWith("/avatars/")) {
    return null;
  }

  const filename = image.slice("/avatars/".length);

  if (!filename || filename.includes("/")) {
    return null;
  }

  return filename;
}
