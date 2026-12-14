/** The number a person typed, with a comma or a point for its decimals: NaN where it is none. An
 * empty text is 0, as `Number` reads it. */
export function typedNumber(text: string): number {
  return Number(text.trim().replace(",", "."));
}
