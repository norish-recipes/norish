import type { readSpokenPhrase } from "@norish/shared/lib/spoken-pantry";

/** Spoken rows as `name | amount | unit | date`, a dash where one is empty. */
export const rowsOf = (rows: ReturnType<typeof readSpokenPhrase>["rows"]) =>
  rows.map((row) =>
    [row.name, row.amount ?? "-", row.unit ?? "-", row.expiryDate ?? "-"].join(" | ")
  );
