import { foldName, wordSpans } from "./fold-name";
import { mayBeASlip, slipLengths, slipsNear } from "./name-slips";

/** A name to offer, and the text choosing it puts in the field. */
export interface Completion {
  text: string;
  fill: string;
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
  at: number;
  fold: string;
}

/** The words of a candidate: where each starts in its NFC text, and its fold. */
function wordsOf(text: string): Word[] {
  return wordSpans(text)
    .map((span) => ({ at: span.start, fold: foldName(span.word) }))
    .filter((word) => word.fold !== "");
}

/** What a tier-1 match fills: the typed text, then the candidate after the characters it covered. */
function fillAfterTyped(typed: string, tail: string, typedFold: string): string {
  let used = 0;

  while (foldName(tail.slice(0, used)).length < typedFold.length) used += 1;

  return typed.trimEnd() + tail.slice(used);
}

/**
 * The Completions for `typed` among `candidates` (best first), and the ghost text. Matching ignores
 * case and diacritics; a result is only for the exact `typed` it was computed from.
 */
export function completionsFor(typed: string, candidates: readonly string[]): Completions {
  const typedFold = foldName(typed);
  const none: Completions = { offered: [], ghost: null };

  if (typedFold === "") return none;

  const seen = new Set<string>([typedFold]);
  const wordStart: Completion[] = [];
  const slips: { text: string; tail: string; prefix: string; index: number }[] = [];
  const inside: Completion[] = [];
  const { min, max } = slipLengths(typedFold);

  for (const candidate of candidates) {
    const text = candidate.normalize("NFC");
    const fold = foldName(text);

    if (seen.has(fold)) continue;
    seen.add(fold);

    const words = wordsOf(text);
    const tails = words.map((word) => ({
      tail: text.slice(word.at),
      fold: word.at === 0 ? fold : foldName(text.slice(word.at)),
    }));
    const start = tails.find((tail) => tail.fold.startsWith(typedFold));

    if (start) {
      wordStart.push({ text, fill: fillAfterTyped(typed, start.tail, typedFold) });
      continue;
    }

    if (mayBeASlip(typedFold)) {
      for (const { tail, fold: tailFold } of tails) {
        for (let length = min; length <= max && length <= tailFold.length; length += 1) {
          slips.push({ text, tail, prefix: tailFold.slice(0, length), index: slips.length });
        }
      }
    }

    const at = fold.indexOf(typedFold);

    if (typedFold.length >= SHORTEST_INSIDE && at >= 0) {
      let offset = 0;
      let matched = words[0]!;

      for (const word of words) {
        if (offset > at) break;
        matched = word;
        offset += word.fold.length + 1;
      }

      inside.push({ text, fill: text.slice(matched.at) });
    }
  }

  const slipped = slipsNear(
    typedFold,
    slips,
    (item) => item.prefix,
    (item) => item.text
  ).map(({ item }) => ({ text: item.text, fill: item.tail }));

  const slippedTexts = new Set(slipped.map((completion) => completion.text));
  const offered = [
    ...wordStart,
    ...slipped,
    ...inside.filter((completion) => !slippedTexts.has(completion.text)),
  ].slice(0, OFFERED);

  const ghostable = offered
    .filter((completion) => wordStart.includes(completion))
    .filter((completion) => foldName(completion.fill).length > typedFold.length);
  const best = ghostable[0];
  const ghost = best
    ? ghostable
        .filter((other) => foldName(best.fill).startsWith(foldName(other.fill)))
        .reduce((short, other) => (other.fill.length < short.fill.length ? other : short), best)
    : null;

  return { offered, ghost };
}
