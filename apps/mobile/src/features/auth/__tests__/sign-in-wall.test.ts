import { columnDrift, WALL_COLUMNS } from "@/features/auth/utils/sign-in-wall";
import { describe, expect, it } from "vitest";

describe("the sign-in photo wall", () => {
  it("holds the twelve photos once, four per column in the list's order", () => {
    expect(WALL_COLUMNS.map((column) => column.tiles.map((tile) => tile.photo))).toEqual([
      ["pancakes-syrup", "salad-lettuce", "food-burger", "mexican-tacos"],
      ["waffles-breakfast", "salmon-zucchini", "pasta-salad", "pho-soup"],
      ["bowl-soup", "tomatoes-bocconcini", "pizza-cheese", "pancake-raspberry"],
    ]);
  });

  it("drifts each column the other way from its neighbour", () => {
    expect(WALL_COLUMNS.map((column) => column.up)).toEqual([true, false, true]);
  });

  it("moves a column one loop, from the board's start", () => {
    expect(WALL_COLUMNS.map((column) => columnDrift(column, false))).toEqual([
      { start: -70, end: -910 },
      { start: -1030, end: -150 },
      { start: -26, end: -866 },
    ]);
  });

  it("stands still under Reduce Motion", () => {
    for (const column of WALL_COLUMNS) {
      const { start, end } = columnDrift(column, true);

      expect(end).toBe(start);
      expect(start).toBe(columnDrift(column, false).start);
    }
  });
});
