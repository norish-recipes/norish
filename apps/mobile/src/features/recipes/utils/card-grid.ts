import type { RecipeViewMode } from "@norish/shared/contracts/zod/device-preferences";

// The cards' outer edge and the gap between columns.
const GRID_EDGE = 20;
const GRID_GAP = 12;

/** The Library's columns: a grid of 2 or a list of 1, twice as many unfolded. */
export function libraryColumns(variant: RecipeViewMode, unfolded: boolean) {
  return (variant === "grid" ? 2 : 1) * (unfolded ? 2 : 1);
}

/** A cell's side margins; cells are equally wide, so edges and gaps are shared out. Margins, as with
 * 4 columns one side is -1 pt, which Yoga would clamp to 0 as padding. */
export function cellSpacing(column: number, columns: number) {
  const each = (2 * GRID_EDGE + (columns - 1) * GRID_GAP) / columns;
  const marginLeft = GRID_EDGE + column * (GRID_GAP - each);

  return { marginLeft, marginRight: each - marginLeft };
}
