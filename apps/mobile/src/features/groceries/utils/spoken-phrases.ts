import type { checkSpokenFoods } from "@norish/shared/lib/spoken-foods";
import { asSpoken, wordOf } from "@norish/shared/lib/spoken-pantry";

import type { PhraseReader } from "../hooks/use-phrase-reader";

/** A word as said, `used` where a row was read from it. */
type SpokenWord = ReturnType<typeof checkSpokenFoods>["words"][number];

/** One phrase, whose rows are the list's group of that name. */
export interface Phrase {
  group: string;
  talk: number;
  /** The language it was spoken in, and the reader chosen for that as it began, null until known:
   * every reading of it uses these. */
  locale: string;
  reader: PhraseReader | null;
  text: string;
  /** Still changing; `was` is its last final text where it goes on from one. */
  open: boolean;
  was: string | null;
  /** The words of its newest reading, which the text may have grown past. */
  read: readonly SpokenWord[];
  state: "reading" | "read" | "failed";
  /** This text was handed to the reader, which has not answered. */
  asked: boolean;
}

/** The phrase's words now, each as its newest reading left it. */
export const wordsNow = ({ text, read }: Pick<Phrase, "text" | "read">) =>
  asSpoken(text)
    .split(/\s+/)
    .filter(Boolean)
    .map((word, at) => {
      const known = read[at] !== undefined && wordOf(read[at].word) === wordOf(word);

      return { word, known, used: known && read[at]!.used };
    });

/** The words from the first its newest reading didn't have. */
export const unreadWords = (phrase: Pick<Phrase, "text" | "read">) => {
  const words = wordsNow(phrase);
  const from = words.findIndex(({ known }) => !known);

  return from < 0
    ? ""
    : words
        .slice(from)
        .map(({ word }) => word)
        .join(" ");
};
