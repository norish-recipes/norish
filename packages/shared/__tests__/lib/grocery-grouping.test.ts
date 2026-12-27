/**
 * What makes one row of the grouped list: one name, measured one way, at one
 * Store, under one aisle. The unit is part of it because a group states a
 * single total, and 300 g heavy cream plus a heavy cream with no measure is
 * not 301 g of anything (#562).
 */
import { describe, expect, it } from "vitest";

import type { UnitsMap } from "@norish/config/zod/server-config";
import type { GroceryDto } from "@norish/shared/contracts";
import defaultUnits from "@norish/config/units.default.json";
import {
  groupGroceriesByIngredient,
  normalizeIngredientNameForGrouping,
  normalizeUnitForGrouping,
} from "@norish/shared/lib/grocery-grouping";
import { parseIngredientLine } from "@norish/shared/lib/ingredient-line";

const units = defaultUnits as UnitsMap;

let nextSortOrder = 0;

function grocery(
  name: string,
  amount: number | null = null,
  unit: string | null = null,
  storeId: string | null = "store-a"
): GroceryDto {
  nextSortOrder += 1;

  return {
    id: `${name}|${amount ?? ""}|${unit ?? ""}|${nextSortOrder}`,
    name,
    amount,
    unit,
    isDone: false,
    storeId,
    sortOrder: nextSortOrder,
  } as unknown as GroceryDto;
}

/** The groups of one Store, as the list shows them. */
function groupsOf(
  groceries: GroceryDto[],
  aisleOf?: (grocery: GroceryDto) => string | null,
  storeId: string | null = "store-a"
) {
  return groupGroceriesByIngredient(groceries, () => null, units, aisleOf).get(storeId) ?? [];
}

/** What a group says it is: its total, its unit, and how many lines are under it. */
const shapeOf = (groups: ReturnType<typeof groupsOf>) =>
  groups.map((group) => ({
    name: group.displayName,
    totalAmount: group.totalAmount,
    displayUnit: group.displayUnit,
    sources: group.sources.length,
  }));

describe("groupGroceriesByIngredient", () => {
  it("keeps a measured line and an unmeasured one of the same name apart", () => {
    const groups = groupsOf([grocery("heavy cream"), grocery("heavy cream", 300, "g")]);

    expect(shapeOf(groups)).toEqual([
      { name: "heavy cream", totalAmount: 1, displayUnit: null, sources: 1 },
      { name: "heavy cream", totalAmount: 300, displayUnit: "gram", sources: 1 },
    ]);
  });

  it("adds up what is measured the same way, however the unit is written", () => {
    const groups = groupsOf([
      grocery("bloem", 300, "g"),
      grocery("bloem", 200, "gram"),
      grocery("bloem", 100, "grams"),
    ]);

    expect(shapeOf(groups)).toEqual([
      { name: "bloem", totalAmount: 600, displayUnit: "gram", sources: 3 },
    ]);
  });

  it("groups a typed German unit with a recipe's unit id", () => {
    const groups = groupsOf([grocery("Öl", 2, "EL"), grocery("Öl", 1, "tablespoon")]);

    expect(shapeOf(groups)).toEqual([
      { name: "Öl", totalAmount: 3, displayUnit: "tablespoon", sources: 2 },
    ]);
  });

  it("groups a unit the map doesn't know in any case", () => {
    const groups = groupsOf([grocery("eggs", 2, "Trays"), grocery("eggs", 1, "trays")]);

    expect(shapeOf(groups)).toEqual([
      { name: "eggs", totalAmount: 3, displayUnit: "trays", sources: 2 },
    ]);
  });

  it("reads T as tablespoons and t as teaspoons with a map that is still empty", () => {
    const lines = [grocery("butter", 1, "T"), grocery("butter", 1, "t")];
    const unmapped = groupGroceriesByIngredient(lines, () => null, {}).get("store-a") ?? [];

    // 15 ml + 5 ml is 4 teaspoons; two of either unit would read differently.
    expect(shapeOf(unmapped)).toEqual([
      { name: "butter", totalAmount: 4, displayUnit: "teaspoon", sources: 2 },
    ]);
  });

  it.each([
    [[1, "tbsp"], [3, "tsp"], 2, "tablespoon"],
    [[1, "kg"], [500, "g"], 1.5, "kilogram"],
    [[1, "cup"], [1, "tsp"], 1.020833, "cup"],
    // 1 kg + 25 g is at the edge of the tolerance, and 26 g is past it.
    [[1, "kg"], [25, "g"], 1.025, "kilogram"],
    [[1, "kg"], [26, "g"], 1026, "gram"],
    // The same from below a quarter number.
    [[0.95, "kg"], [25, "g"], 0.975, "kilogram"],
    [[0.95, "kg"], [24, "g"], 974, "gram"],
    // No quarter number in either unit: the largest that gives at least 1.
    [[1, "cup"], [0.3, "tbsp"], 1.01875, "cup"],
    [[0.1, "cup"], [1, "tsp"], 5.8, "teaspoon"],
    // Near zero is not a quarter number.
    [[0.01, "kg"], [0.3, "g"], 10.3, "gram"],
  ] as const)("adds %j and %j up to %d %s", (first, second, totalAmount, displayUnit) => {
    const groups = groupsOf([grocery("olie", ...first), grocery("olie", ...second)]);

    expect(shapeOf(groups)).toEqual([{ name: "olie", totalAmount, displayUnit, sources: 2 }]);
  });

  it.each([
    [[1, "heaping tablespoon"], [3, "tsp"], 2],
    [[1, "scant tablespoon"], [1, "tablespoon"], 2],
    [[1, "tablespoon"], [1, "scant tablespoon"], 2],
    [[1, "heaping tablespoon"], [1, "heaping tablespoon"], 2],
  ] as const)("adds %j and %j up in plain spoons", (first, second, totalAmount) => {
    const groups = groupsOf([grocery("olie", ...first), grocery("olie", ...second)]);

    expect(shapeOf(groups)).toEqual([
      { name: "olie", totalAmount, displayUnit: "tablespoon", sources: 2 },
    ]);
  });

  it.each(["heaping tablespoon", "scant tablespoon"])(
    "adds %s up as a plain spoon before the units map has loaded, in either order",
    (unit) => {
      const lines = [grocery("olie", 1, unit), grocery("olie", 1, "tablespoon")];

      for (const ordered of [lines, [...lines].reverse()]) {
        const groups = groupGroceriesByIngredient(ordered, () => null, {}).get("store-a") ?? [];

        expect(shapeOf(groups)).toEqual([
          { name: "olie", totalAmount: 2, displayUnit: "tablespoon", sources: 2 },
        ]);
      }
    }
  );

  it("leaves a heaping spoon on its own as written", () => {
    expect(groupsOf([grocery("olie", 1, "heaping tablespoon")])[0]?.displayUnit).toBe(
      "heaping_tablespoon"
    );
  });

  it("never adds a weight to a volume, and leaves the lines as written", () => {
    const groups = groupsOf([grocery("olie", 200, "g"), grocery("olie", 1, "tbsp")]);

    expect(groups.map((group) => group.displayUnit)).toEqual(["gram", "tablespoon"]);
    expect(groups[1]?.sources[0]?.grocery).toMatchObject({ amount: 1, unit: "tbsp" });
  });

  it("keeps one group, under one key, when the total's unit changes", () => {
    const [before] = groupsOf([grocery("melk", 500, "ml")]);
    const [after] = groupsOf([grocery("melk", 500, "ml"), grocery("melk", 1, "l")]);

    expect(after?.displayUnit).toBe("liter");
    expect(after?.groupKey).toBe(before?.groupKey);
  });

  it("adds a custom unit of the units map only to itself", () => {
    const custom: UnitsMap = {
      ...units,
      mug: { short: [], plural: [], alternates: ["mug", "mugs"] },
    };
    const lines = [grocery("melk", 1, "mug"), grocery("melk", 2, "mugs"), grocery("melk", 1, "l")];
    const groups = groupGroceriesByIngredient(lines, () => null, custom).get("store-a") ?? [];

    expect(shapeOf(groups)).toEqual([
      { name: "melk", totalAmount: 3, displayUnit: "mug", sources: 2 },
      { name: "melk", totalAmount: 1, displayUnit: "liter", sources: 1 },
    ]);
  });

  it("groups Packs with packs, with or without a map that knows them", () => {
    const lines = [grocery("chips", 2, "Packs"), grocery("chips", 1, "packs")];
    const unmapped = groupGroceriesByIngredient(lines, () => null, {}).get("store-a") ?? [];

    expect(shapeOf(groupsOf(lines))).toEqual([
      { name: "chips", totalAmount: 3, displayUnit: "pack", sources: 2 },
    ]);
    expect(shapeOf(unmapped)).toEqual([
      { name: "chips", totalAmount: 3, displayUnit: "packs", sources: 2 },
    ]);
  });

  it("gives every measure of one name its own row", () => {
    const groups = groupsOf([grocery("melk", 300, "g"), grocery("melk", 200, "ml")]);

    expect(shapeOf(groups)).toEqual([
      { name: "melk", totalAmount: 300, displayUnit: "gram", sources: 1 },
      { name: "melk", totalAmount: 200, displayUnit: "milliliter", sources: 1 },
    ]);
    expect(new Set(groups.map((group) => group.groupKey)).size).toBe(2);
  });

  it("counts a line that states no amount as one of what its group counts", () => {
    const groups = groupsOf([grocery("citroen"), grocery("citroen", 2), grocery("citroen")]);

    expect(shapeOf(groups)).toEqual([
      { name: "citroen", totalAmount: 4, displayUnit: null, sources: 3 },
    ]);
  });

  it("counts the Purchase Amount chosen for a line that states no unit, but never for a measure (#603)", () => {
    const chosen = (line: GroceryDto, purchaseAmount: number) => ({ ...line, purchaseAmount });
    const groups = groupsOf([
      chosen(grocery("ui"), 4),
      chosen(grocery("ui", 2), 3),
      chosen(grocery("kip", 300, "g"), 2),
    ]);

    expect(shapeOf(groups)).toEqual([
      { name: "ui", totalAmount: 7, displayUnit: null, sources: 2 },
      { name: "kip", totalAmount: 300, displayUnit: "gram", sources: 1 },
    ]);
  });

  it("folds a qualifier into the name it qualifies, when both are measured the same", () => {
    const groups = groupsOf([grocery("kip", 500, "g"), grocery("kip (diepvries)", 300, "g")]);

    expect(shapeOf(groups)).toEqual([
      { name: "kip", totalAmount: 800, displayUnit: "gram", sources: 2 },
    ]);
  });

  it("never lets a group straddle two aisles, whatever it is measured in", () => {
    const vers = grocery("kip", 500, "g");
    const diepvries = grocery("kip (diepvries)", 300, "g");
    const groups = groupsOf([vers, diepvries], (item) =>
      item.id === diepvries.id ? "aisle-frozen" : "aisle-meat"
    );

    expect(shapeOf(groups)).toEqual([
      { name: "kip", totalAmount: 500, displayUnit: "gram", sources: 1 },
      { name: "kip", totalAmount: 300, displayUnit: "gram", sources: 1 },
    ]);
    expect(groups.map((group) => group.aisleId)).toEqual(["aisle-meat", "aisle-frozen"]);
  });

  it("groups within a Store, never across two", () => {
    const grouped = groupGroceriesByIngredient(
      [grocery("melk", 1, "l"), grocery("melk", 1, "l", "store-b")],
      () => null
    );

    expect(grouped.get("store-a")).toHaveLength(1);
    expect(grouped.get("store-b")).toHaveLength(1);
    expect(grouped.get("store-a")?.[0]?.totalAmount).toBe(1);
  });
});

describe("normalizeIngredientNameForGrouping", () => {
  it("leaves out what is in brackets, with the spaces around it", () => {
    expect(normalizeIngredientNameForGrouping("  Tomatoes (diced)  [optional] {fresh}  ")).toBe(
      "tomatoes"
    );
    expect(normalizeIngredientNameForGrouping("Onion (red)chopped")).toBe("onion chopped");
    expect(normalizeIngredientNameForGrouping("Salt\t(to taste)\tand  pepper")).toBe(
      "salt and pepper"
    );
    expect(normalizeIngredientNameForGrouping("(2)")).toBe("");
  });

  it("leaves out brackets inside brackets too, and keeps a bracket that never closes", () => {
    expect(normalizeIngredientNameForGrouping("Tomatoes (canned (400 g))")).toBe("tomatoes");
    expect(normalizeIngredientNameForGrouping("Flour [type 00 (or plain)] sifted")).toBe(
      "flour sifted"
    );
    expect(normalizeIngredientNameForGrouping("Onion (red")).toBe("onion (red");
  });

  it("names a group without the brackets of its first line", () => {
    const [group] = groupsOf([grocery("Tomatoes  (diced) [optional]", 2), grocery("tomatoes", 1)]);

    expect(group?.displayName).toBe("Tomatoes");
    expect(group?.sources).toHaveLength(2);
  });

  it("names a group without nested brackets either", () => {
    const [group] = groupsOf([grocery("Tomatoes (canned (400 g))", 1)]);

    expect(group?.displayName).toBe("Tomatoes");
  });
});

describe("normalizeUnitForGrouping", () => {
  it("compares unit ids, and other words in lower case", () => {
    expect(normalizeUnitForGrouping("EL", units)).toBe("tablespoon");
    expect(normalizeUnitForGrouping("tablespoon", units)).toBe("tablespoon");
    expect(normalizeUnitForGrouping(" Trays ", units)).toBe("trays");
    expect(normalizeUnitForGrouping("  ", units)).toBe("");
    expect(normalizeUnitForGrouping(null, units)).toBe("");
  });

  it("keeps T and t apart with an empty map, as every unit word folds", () => {
    expect(normalizeUnitForGrouping("T", {})).toBe("T");
    expect(normalizeUnitForGrouping("t", {})).toBe("t");
    expect(normalizeUnitForGrouping("Packs", {})).toBe(normalizeUnitForGrouping("packs", {}));
  });

  it("gives a unit sent as a word the key of the unit the same word parses to", () => {
    expect(normalizeUnitForGrouping("lbs", units)).toBe("pound");
    expect(normalizeUnitForGrouping("lbs", units)).toBe(
      normalizeUnitForGrouping(parseIngredientLine("2 lbs beef", units)!.unit, units)
    );
  });
});
