import { foldName, wordSpans } from "./fold-name";
import { mayBeASlip, slipLengths, slipsNear } from "./name-slips";

/** A name to offer, and the text choosing it puts in the field. */
export interface Completion {
  text: string;
  fill: string;
}

/** A Completion with where its candidate stands in the input, and whether it may be ghost text. */
export interface Ranked extends Completion {
  position: number;
  /** The fill is the typed text plus a suffix. */
  continues: boolean;
}

export interface Completions {
  /** At most three, higher tiers first, candidate order kept within a tier. */
  offered: Completion[];
  /** The best word-start Completion, with the shorter of two that continue each other. */
  ghost: Completion | null;
}

const OFFERED = 3;
const SHORTEST_INSIDE = 3;

interface Word {
  start: number;
  fold: string;
}

/** The words of a candidate: where each starts in its NFC text, and its fold. */
function wordsOf(text: string): Word[] {
  return wordSpans(text)
    .map((span) => ({ start: span.start, fold: foldName(span.word) }))
    .filter((word) => word.fold !== "");
}

/**
 * What a word-start match fills: the typed text as typed, then the candidate after the characters
 * it covered. Null where that cannot hold ("tik " is not "Tikka"); `continues` is false when
 * nothing would be added, and the whole candidate fills instead.
 */
function wordStartFill(
  typed: string,
  finished: boolean,
  typedFold: string,
  tail: string,
  text: string
): { fill: string; continues: boolean } | null {
  let used = 0;

  while (used < tail.length && foldName(tail.slice(0, used)).length < typedFold.length) used += 1;

  if (foldName(tail.slice(0, used)) !== typedFold) return null;

  const rest = tail.slice(used);
  const next = wordSpans(rest)[0]?.start;

  if (finished && next === 0) return null;

  const suffix = finished ? rest.slice(next ?? rest.length) : rest;

  return foldName(suffix) === ""
    ? { fill: text, continues: false }
    : { fill: typed + suffix, continues: true };
}

/**
 * Every candidate that matches `typed`, in rule order, none dropped or merged: what a caller with
 * its own rows (the same name twice) orders them by, through `position`.
 */
export function rankCompletions(typed: string, candidates: readonly string[]): Ranked[] {
  const typedFold = foldName(typed);

  if (typedFold === "") return [];

  const letters = typedFold.replaceAll(" ", "");
  const finished = foldName([...typed].at(-1)) === "";
  const wordStart: Ranked[] = [];
  const slips: { position: number; text: string; tail: string; prefix: string }[] = [];
  const inside: Ranked[] = [];
  const { min, max } = slipLengths(typedFold);

  candidates.forEach((candidate, position) => {
    const text = candidate.normalize("NFC");
    const fold = foldName(text);

    if (fold === typedFold) return;

    const words = wordsOf(text);
    const tails = words.map((word) => ({
      tail: text.slice(word.start),
      fold: word.start === 0 ? fold : foldName(text.slice(word.start)),
    }));

    for (const { tail, fold: tailFold } of tails) {
      const filled =
        tailFold.startsWith(typedFold) && wordStartFill(typed, finished, typedFold, tail, text);

      if (filled) {
        wordStart.push({ text, position, ...filled });
        return;
      }
    }

    if (finished) return;

    if (mayBeASlip(letters)) {
      for (const { tail, fold: tailFold } of tails) {
        for (let length = min; length <= max && length <= tailFold.length; length += 1) {
          slips.push({ position, text, tail, prefix: tailFold.slice(0, length) });
        }
      }
    }

    const foldIndex = fold.indexOf(typedFold);

    if (letters.length >= SHORTEST_INSIDE && foldIndex >= 0) {
      let wordFoldIndex = 0;
      let matched = words[0]!;

      for (const word of words) {
        if (wordFoldIndex > foldIndex) break;
        matched = word;
        wordFoldIndex += word.fold.length + 1;
      }

      inside.push({ text, position, fill: text.slice(matched.start), continues: false });
    }
  });

  const slipped = slipsNear(
    typedFold,
    slips,
    (item) => item.prefix,
    (item) => String(item.position)
  ).map(({ item }) => ({ ...item, fill: item.tail, continues: false }));

  const slippedPositions = new Set(slipped.map((completion) => completion.position));

  return [
    ...wordStart,
    ...slipped.map(({ text, position, fill, continues }) => ({ text, position, fill, continues })),
    ...inside.filter((completion) => !slippedPositions.has(completion.position)),
  ];
}

/**
 * The Completions for `typed` among `candidates` (best first), and the ghost text. Matching ignores
 * case and diacritics; a result is only for the exact `typed` it was computed from.
 */
export function completionsFor(typed: string, candidates: readonly string[]): Completions {
  const fills = new Set<string>();
  const ranked = rankCompletions(typed, candidates)
    .filter((completion) => {
      const fillFold = foldName(completion.fill);

      return !fills.has(fillFold) && fills.add(fillFold);
    })
    .slice(0, OFFERED);

  const ghostable = ranked.filter((completion) => completion.continues);
  const best = ghostable[0];
  const ghost = best
    ? ghostable
        .filter((other) => foldName(best.fill).startsWith(foldName(other.fill)))
        .reduce((short, other) => (other.fill.length < short.fill.length ? other : short), best)
    : null;
  const plain = ({ text, fill }: Completion) => ({ text, fill });

  return { offered: ranked.map(plain), ghost: ghost && plain(ghost) };
}
