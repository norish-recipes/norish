/** A number as a `numeric` column stores it; null stays null. */
export const toNumeric = (value: number | null): string | null =>
  value === null ? null : String(value);

/** A `numeric` column's text as a number; null stays null. */
export const fromNumeric = (value: string | null): number | null =>
  value === null ? null : Number(value);
