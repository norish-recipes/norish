/** The value as slots, padded to `slots` with `blank` on the side it grows from: the end for a
 * word, the start for a number. The value's own spaces stay spaces. */
export function toSlots(
  value: string,
  slots: number | undefined,
  keyFrom: "left" | "right",
  blank = " "
) {
  const characters = [...value];
  const padding = Math.max(0, (slots ?? characters.length) - characters.length);
  const blanks = Array.from({ length: padding }, () => blank);

  return keyFrom === "right" ? [...blanks, ...characters] : [...characters, ...blanks];
}

/** The leading number of a formatted value, to tell which way it moved: 0 where there is none. */
export function valueMagnitude(value: string): number {
  const match = value.match(/-?\d+(?:[.,]\d+)?/);

  return match ? Number(match[0].replace(",", ".")) : 0;
}

/** A letter of a script written right to left: Hebrew, Arabic and its forms, Syriac, Thaana, N'Ko. */
const RIGHT_TO_LEFT_LETTER = /[\u0590-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFF]/;

/**
 * Which way a row of slots runs, read off the value rather than the page: a word in a
 * right-to-left script runs right to left whatever the page's direction, and a number or a
 * left-to-right word runs left to right, so "25" never reads "52" on a Hebrew page and
 * "הספרייה" never reads "היירפסה" in a left-to-right row.
 */
export function slotDirection(value: string): "ltr" | "rtl" {
  return RIGHT_TO_LEFT_LETTER.test(value) ? "rtl" : "ltr";
}

/**
 * Where a right-to-left row's slots hold left-to-right text, as [start, end) ranges: digits and
 * Latin letters, with the spaces and marks between them ("1 1/2"), but not the spaces at a
 * run's edge, which belong to the words around it. Laid out right to left, "12 מנות" would
 * otherwise read "21 מנות".
 */
export function leftToRightRuns(characters: readonly string[]): Array<[number, number]> {
  const runs: Array<[number, number]> = [];
  const isLeftToRight = (character: string) =>
    !RIGHT_TO_LEFT_LETTER.test(character) && /[\p{L}\p{N}]/u.test(character);
  let index = 0;

  while (index < characters.length) {
    if (!isLeftToRight(characters[index]!)) {
      index += 1;
      continue;
    }
    let end = index + 1;
    let last = index;

    while (end < characters.length && !RIGHT_TO_LEFT_LETTER.test(characters[end]!)) {
      if (isLeftToRight(characters[end]!)) last = end;
      end += 1;
    }
    runs.push([index, last + 1]);
    index = last + 1;
  }

  return runs;
}
