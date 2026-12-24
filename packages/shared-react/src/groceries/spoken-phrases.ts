import { asSpoken, wordOf } from "@norish/shared/lib/spoken-pantry";

/** A word as said, `used` where the list took the row read from it. */
type SpokenWord = { word: string; used: boolean };

/** One phrase, whose rows are the list's group of that name. */
export interface Phrase {
  group: string;
  talk: number;
  /** The language it was spoken in: every reading of it is by who reads that. */
  locale: string;
  text: string;
  /** Counts the changes of its text; `rowsOf` is the one its rows were read from. */
  version: number;
  rowsOf: number;
  /** Still changing; `was` is its last final text where it goes on from one. */
  open: boolean;
  was: string | null;
  /** The words of its newest reading, which the text may have grown past. */
  read: readonly SpokenWord[];
  /** `hearing` while its words are still to come; `failed` without words where none came. */
  state: "hearing" | "reading" | "read" | "failed";
  /** This text was handed to the reader, which has not answered. */
  asked: boolean;
  /** Its recording, kept until its words came; null where the words come by themselves. */
  clip: Promise<Blob> | null;
}

/** A phrase as it begins, before a word of it is known. */
export const newPhrase = (group: string, locale: string, state: "hearing" | "reading"): Phrase => ({
  group,
  talk: 0,
  locale,
  text: "",
  version: 0,
  rowsOf: 0,
  open: false,
  was: null,
  read: [],
  state,
  asked: false,
  clip: null,
});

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

/** A phrase as a listening view shows it. */
export const shownPhrase = (phrase: Phrase) => ({
  group: phrase.group,
  words: wordsNow(phrase),
  /** Its words are still to come. */
  hearing: phrase.state === "hearing",
  /** It ended, and is heard or read now, or waits for that. */
  busy: phrase.state === "hearing" || (phrase.state === "reading" && !phrase.open),
  /** The words a failed reading left, none where the phrase itself was not heard. */
  unread: phrase.state === "failed" && !phrase.open ? unreadWords(phrase) : null,
});

/** What a failed part says of itself; `unread` is the words it left, if any. */
export const failedPart = (unread: string) => (unread ? "partUnread" : "partUnheard");

export type FailedPart = ReturnType<typeof failedPart>;

/** What a screen reader hears of a talk once it is read: how many foods came of it, then what its
 * `failed` parts say of themselves. Beside those, none is not said: a failed part may hold some. */
export const talkTold = (
  words: (key: "heardFoods" | FailedPart, values?: { count: number }) => string,
  count: number,
  failed: readonly FailedPart[]
) =>
  [
    ...(count > 0 || failed.length === 0 ? [words("heardFoods", { count })] : []),
    ...failed.map((part) => words(part)),
  ].join(". ");
