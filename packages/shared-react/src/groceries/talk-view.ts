import type { ToAddRow } from "./use-pantry-to-add";

/** Each bar's share of the level, so the bars rise as a wave rather than a block. */
export const BAR_SHARES = [0.35, 0.6, 0.85, 0.5, 1, 0.7, 0.9, 0.55, 0.3];

/** The one line under a talk's rows: no foods heard, else why they are read word for word. */
export function talkNote<Model extends string = never>(
  noFoods: boolean,
  rows: readonly ToAddRow[],
  plainGroups: readonly string[],
  modelLine: Model | null = null
) {
  if (noFoods) return "noFoods";
  const readPlainly = rows.some(({ group }) => group !== null && plainGroups.includes(group));

  return modelLine ?? (readPlainly ? "readPlain" : null);
}
