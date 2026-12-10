export type TimerMatch = {
  originalText: string;
  durationSeconds: number;
  startIndex: number;
  endIndex: number;
  label: string;
};

export type TimerKeywords = {
  hours?: string[];
  minutes?: string[];
  seconds?: string[];
};

const DECIMAL_NUMBER = "\\d+(?:[.,]\\d+)?";

/** The Arabic comma, semicolon and question mark, which end a word as their Latin forms do. */
const ARABIC_PUNCTUATION = "،؛؟";

/** A Markdown link or recipe link (`[Name](id:…)`), as the renderers read one. */
const MARKDOWN_LINK = /\[[^\]]{0,200}\]\((?:[^()\s]|\([^()\s]*\)){0,500}\)/g;

const parseDecimal = (value: string): number => parseFloat(value.replace(",", "."));

/**
 * Parse timer durations from text using configurable keywords
 *
 * Strategy:
 * 1. Find all "number + unit" patterns (e.g., "15 minuten", "20 minutes")
 * 2. For each match, look backwards up to 2 words to find another number
 * 3. If found, it's a range - use the max value (e.g., "12 tot 15 minuten" => 15 minutes)
 * 4. This approach is language-agnostic and works with any range connector
 *
 * Examples handled:
 *   - "20 minutes" => 20 minutes
 *   - "12 to 15 minutes" => 15 minutes
 *   - "12 tot 15 minuten" => 15 minutes (Dutch)
 *   - "1-2 hours" => 2 hours
 *   - "bake for about 10 minutes" => 10 minutes
 *
 * @param text - The text to parse
 * @param keywords - Optional categorized time unit keywords
 * @returns Array of timer matches found in the text
 */
export function parseTimerDurations(text: string, keywords?: TimerKeywords): TimerMatch[] {
  const matches: TimerMatch[] = [];
  // A link's label and target are never read for a time, nor reached across for a range.
  const links = Array.from(text.matchAll(MARKDOWN_LINK), (link) => ({
    start: link.index,
    end: link.index + link[0].length,
  }));
  const matchedRanges: Array<{ start: number; end: number }> = [...links];

  // Build keyword groups with their multipliers
  const hourKeywords = keywords?.hours ?? ["hour", "hours", "hr", "hrs", "h"];
  const minuteKeywords = keywords?.minutes ?? ["minute", "minutes", "min", "mins", "m"];
  const secondKeywords = keywords?.seconds ?? ["second", "seconds", "sec", "secs", "s"];

  // Combine all keywords and create a mapping to multipliers
  const keywordToMultiplier = new Map<string, number>();

  hourKeywords.forEach((kw) => {
    keywordToMultiplier.set(kw.toLowerCase(), 3600);
  });
  minuteKeywords.forEach((kw) => {
    keywordToMultiplier.set(kw.toLowerCase(), 60);
  });
  secondKeywords.forEach((kw) => {
    keywordToMultiplier.set(kw.toLowerCase(), 1);
  });

  const allKeywords = [...hourKeywords, ...minuteKeywords, ...secondKeywords];
  const timeUnits = allKeywords.map((kw) => kw.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|");

  // Helper function to check if a range overlaps with already-matched ranges
  const overlaps = (start: number, end: number): boolean => {
    return matchedRanges.some((range) => {
      return (
        (start >= range.start && start < range.end) ||
        (end > range.start && end <= range.end) ||
        (start <= range.start && end >= range.end)
      );
    });
  };

  // Pattern for HH:MM:SS or HH:MM or M:SS formats
  // Must check what unit (if any) follows to determine interpretation
  const colonPattern = /(\d{1,2}):(\d{2})(?::(\d{2}))?/g;
  let colonMatch: RegExpExecArray | null = colonPattern.exec(text);

  while (colonMatch !== null) {
    const firstPart = colonMatch[1];
    const secondPart = colonMatch[2];

    if (!firstPart || !secondPart) {
      colonMatch = colonPattern.exec(text);
      continue;
    }

    const first = parseInt(firstPart, 10);
    const second = parseInt(secondPart, 10);
    const third = colonMatch[3] ? parseInt(colonMatch[3], 10) : 0;
    const colonEnd = colonMatch.index + colonMatch[0].length;

    if (overlaps(colonMatch.index, colonEnd)) {
      colonMatch = colonPattern.exec(text);
      continue;
    }

    // Look ahead for time unit keyword after the colon pattern
    const afterText = text.substring(colonEnd, colonEnd + 20);
    const unitMatch = afterText.match(/^\s*(\p{L}+)/iu);
    const unitAfter = unitMatch?.[1]?.toLowerCase() ?? null;

    let durationSeconds: number;

    if (colonMatch[3]) {
      // HH:MM:SS format - always hours:minutes:seconds
      durationSeconds = first * 3600 + second * 60 + third;
    } else {
      // HH:MM or M:SS - check following unit keyword
      if (unitAfter && minuteKeywords.some((k) => k.toLowerCase() === unitAfter)) {
        // Unit is "minutes" or variant => interpret as minutes:seconds
        durationSeconds = first * 60 + second;
      } else if (unitAfter && hourKeywords.some((k) => k.toLowerCase() === unitAfter)) {
        // Unit is "hours" or variant => interpret as hours:minutes
        durationSeconds = first * 3600 + second * 60;
      } else {
        // NO unit or unrecognized => default to hours:minutes
        durationSeconds = first * 3600 + second * 60;
      }
    }

    // Construct the original text including the unit ONLY if it's a valid time keyword
    let fullMatch = colonMatch[0];
    let matchEndIndex = colonEnd;

    // Only include the unit if it's actually a recognized time keyword
    const isValidTimeUnit =
      unitAfter &&
      (hourKeywords.some((k) => k.toLowerCase() === unitAfter) ||
        minuteKeywords.some((k) => k.toLowerCase() === unitAfter) ||
        secondKeywords.some((k) => k.toLowerCase() === unitAfter));

    const unitWord = unitMatch?.[1];

    if (isValidTimeUnit && unitMatch && unitWord) {
      fullMatch += ` ${unitWord}`;
      matchEndIndex = colonEnd + unitMatch[0].length;
    }

    matches.push({
      originalText: fullMatch.trim(),
      durationSeconds,
      startIndex: colonMatch.index,
      endIndex: matchEndIndex,
      label: fullMatch.trim(),
    });

    // Track this matched range to prevent overlaps
    matchedRanges.push({ start: colonMatch.index, end: matchEndIndex });

    colonMatch = colonPattern.exec(text);
  }

  // "20 minutes", "1,5 uur" (a comma and a space stay a list separator); a bold or italic marker
  // ends the keyword ("**20 minutes**") or closes on the number alone ("**20** minutes").
  const TIME_PATTERN = new RegExp(
    `(${DECIMAL_NUMBER})(\\*{1,3}|_{1,3}(?!\\w))?\\s*(${timeUnits})(?=$|\\s|[.,!?;:()\\[\\]{}\"'*_${ARABIC_PUNCTUATION}])`,
    "gi"
  );

  let match: RegExpExecArray | null = TIME_PATTERN.exec(text);

  while (match !== null) {
    const primaryNumberRaw = match[1];
    const marker = match[2] ?? "";
    const unitRaw = match[3];
    // A marker after the number needs its opening right before it; the time takes both. As the
    // renderers read them, underscores mark emphasis only at a word's edge ("step_20_min" is text).
    const openAt = match.index - marker.length;
    const opened =
      !marker ||
      (text.slice(openAt, match.index) === marker &&
        !(marker.startsWith("_") && /\w/.test(text.charAt(openAt - 1))));

    if (!primaryNumberRaw || !unitRaw || !opened) {
      match = TIME_PATTERN.exec(text);
      continue;
    }

    const primaryNumber = parseDecimal(primaryNumberRaw);
    const unit = unitRaw.toLowerCase();
    const matchStart = openAt;
    const matchEnd = match.index + match[0].length;

    // Skip if this match overlaps with an already-matched colon pattern
    if (!overlaps(matchStart, matchEnd)) {
      // Look backwards from the match to find another number within ~2-3 words
      const lookFrom = Math.max(
        0,
        matchStart - 30,
        ...links.filter((link) => link.end <= matchStart).map((link) => link.end)
      );
      const beforeText = text.substring(lookFrom, matchStart);

      // A range's first number ("12 tot 15", "12-15"), never across a comma ("10 mins, 5 hrs") or
      // a marker; before an emphasised number only a connector joins it ("5–_10_", not "2 **10**").
      const connector = marker ? "+" : "*";
      const priorNumberPattern = new RegExp(
        `(${DECIMAL_NUMBER})\\s*[^\\s\\d,،*_]${connector}\\s*$`
      );
      const priorMatch = beforeText.match(priorNumberPattern);

      let rangeStart: number | null = null;
      let fullMatchStart = matchStart;

      if (priorMatch) {
        const priorValue = priorMatch[1];
        const priorIndex = priorMatch.index;

        if (priorValue && priorIndex !== undefined) {
          rangeStart = parseDecimal(priorValue);
          // Adjust the full match start to include the range start
          fullMatchStart = matchStart - (beforeText.length - priorIndex);
        }
      }

      // Look up the multiplier for this keyword
      const multiplier = keywordToMultiplier.get(unit) ?? 60; // Default to minutes

      // Use the maximum value if it's a range, otherwise use the primary number
      const duration = rangeStart !== null ? Math.max(rangeStart, primaryNumber) : primaryNumber;
      const durationSeconds = duration * multiplier;

      // Construct the original text (include range if found), without a number's own markers
      const span = text.substring(fullMatchStart, matchEnd);
      const originalText = marker ? span.replaceAll(marker, "") : span;

      matches.push({
        originalText: originalText.trim(),
        durationSeconds,
        startIndex: fullMatchStart,
        endIndex: matchEnd,
        label: originalText.trim(),
      });

      // Track this matched range to prevent overlaps
      matchedRanges.push({ start: fullMatchStart, end: matchEnd });
    }

    match = TIME_PATTERN.exec(text);
  }

  // Reading order: a timer link's index is its place in this list.
  return matches.sort((a, b) => a.startIndex - b.startIndex);
}

/** The link scheme a step's text marks its durations with, `norish-timer:<match index>`. */
export const TIMER_HREF_PREFIX = "norish-timer:";

const MARKDOWN_LABEL_ESCAPE = /[\\[\]]/g;

/** Each duration, in parseTimerDurations' order, as a `norish-timer:<index>` link; overlaps keep the first. */
export function markTimers(text: string, timerMatches: TimerMatch[]): string {
  if (timerMatches.length === 0) return text;

  let result = "";
  let currentIndex = 0;

  timerMatches.forEach((match, index) => {
    if (match.startIndex < currentIndex) return;

    result += text.slice(currentIndex, match.startIndex);
    result += `[${match.originalText.replace(MARKDOWN_LABEL_ESCAPE, "\\$&")}](${TIMER_HREF_PREFIX}${index})`;
    currentIndex = match.endIndex;
  });

  return result + text.slice(currentIndex);
}
