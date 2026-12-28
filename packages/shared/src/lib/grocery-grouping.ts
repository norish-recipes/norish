import type { UnitsMap } from "@norish/config/zod/server-config";
import type { GroceryDto } from "@norish/shared/contracts";

import { stripBracketed } from "./helpers";
import { storedUnit } from "./ingredient-line";
import { foldUnitWord } from "./unit-localization";
import { isMeasure, resolveUnit } from "./units";

/**
 * Client-side grocery grouping for combining identical ingredients in store view.
 * A group is one name measured one way (weights, volumes, or one other unit),
 * within one store and one aisle, so the amounts under it always add up to something the shopper asked for.
 */

/**
 * Normalize ingredient name: lowercase, strip qualifiers like (diced), [optional].
 */
/** Lines in the order the list shows them, a missing sort order first. */
export const bySortOrder = (a: { sortOrder?: number | null }, b: { sortOrder?: number | null }) =>
  (a.sortOrder ?? 0) - (b.sortOrder ?? 0);

export function normalizeIngredientNameForGrouping(name: string | null): string {
  if (!name) return "";

  return stripBracketed(name, "roundSquareOrCurly").replace(/\s+/g, " ").trim().toLowerCase();
}

/** A unit as groups compare it: its units-map id, else the word folded ("Packs" is "packs"). */
export function normalizeUnitForGrouping(unit: string | null, customUnits: UnitsMap = {}): string {
  const id = storedUnit(unit, customUnits);

  if (!id) return "";

  return Object.hasOwn(customUnits, id) ? id : foldUnitWord(id);
}

/**
 * The amount a row shows for a grocery. A line that states no unit is a count
 * of things to buy, so the Purchase Amount the shopper chose is that count
 * (ADR-0030); a measure stays the requirement, and its purchase shows beside
 * the price.
 */
export function shownAmount(
  grocery: Pick<GroceryDto, "amount" | "unit" | "purchaseAmount">
): number | null | undefined {
  return grocery.unit ? grocery.amount : (grocery.purchaseAmount ?? grocery.amount);
}

export interface GroupedGrocerySource {
  grocery: GroceryDto;
  recipeName: string | null;
}

/** The unit a line groups by beside its name: weights together, volumes together, any other unit, or
 * none, only with itself. `size` is one of the unit in its measure's base. */
export function groupingUnit(unit: string | null, customUnits?: UnitsMap) {
  const id = normalizeUnitForGrouping(unit, customUnits);
  const resolved = resolveUnit(id);

  return isMeasure(resolved)
    ? { unit: id, measure: `family:${resolved!.family}`, size: resolved!.magnitude }
    : { unit: id, measure: id, size: 1 };
}

// How far from a whole, half or quarter still counts as one: 1 cup + 1 tsp stays 1.02 cups.
const QUARTER_TOLERANCE = 0.025;

const isQuarterNumber = (value: number) => {
  const nearest = Math.round(value * 4) / 4;

  // The epsilon keeps 0.975 within 0.025 of 1 in floating point.
  return nearest > 0 && Math.abs(value - nearest) <= QUARTER_TOLERANCE + 1e-9;
};

/** Added up with other lines, a heaping or scant spoon is a plain one. */
function plainSpoon(unit: string): string {
  const id = resolveUnit(unit)?.id;

  return id === "teaspoon" || id === "tablespoon" ? id : unit;
}

/**
 * A group's total and its unit. Weights and volumes are converted to the largest unit on the
 * lines that gives a quarter number, else the largest that gives at least 1. The units are as
 * `groupingUnit` answers them.
 */
export function totalOf(stated: { amount: number; unit: string }[]) {
  const lines =
    stated.length > 1 ? stated.map((line) => ({ ...line, unit: plainSpoon(line.unit) })) : stated;
  const measures = lines.flatMap(({ amount, unit }) => {
    const resolved = resolveUnit(unit);

    return isMeasure(resolved) ? [{ amount, unit, size: resolved!.magnitude }] : [];
  });

  // Not a measure: every line has the same unit, so the amounts simply add.
  if (measures.length === 0) {
    return { amount: lines.reduce((sum, line) => sum + line.amount, 0), unit: lines[0]!.unit };
  }

  const base = measures.reduce((sum, line) => sum + line.amount * line.size, 0);
  const totals = measures
    .sort((a, b) => b.size - a.size)
    // Rounded to shed float noise from the conversion.
    .map(({ unit, size }) => ({ unit, amount: Number((base / size).toFixed(6)) }));

  return (
    totals.find((total) => isQuarterNumber(total.amount)) ??
    totals.find((total) => total.amount >= 1) ??
    totals.at(-1)!
  );
}

export interface GroceryGroup {
  groupKey: string;
  displayName: string;
  normalizedName: string;
  /** The canonical unit the total is in; "" when the lines are measured in none. */
  normalizedUnit: string;
  storeId: string | null;
  /** The aisle its Store files the group's name under, or null: groups are per aisle per Store (ADR-0031). */
  aisleId: string | null;
  totalAmount: number;
  displayUnit: string | null;
  sources: GroupedGrocerySource[];
  allDone: boolean;
  anyDone: boolean;
  primaryId: string;
}

/** The decimals a group's total shows: two when several lines add up (1.02 cups), else one. */
export const totalDecimals = (group: Pick<GroceryGroup, "sources">): 1 | 2 =>
  group.sources.length > 1 ? 2 : 1;

const noAisle = (): string | null => null;

/**
 * Group groceries by exact normalized name and unit within each store — and
 * within each aisle: a group never straddles aisles, so "kip" filed in Vlees
 * and "kip (diepvries)" filed in Diepvries are two groups even though they
 * fold to one grouping name (ADR-0031). `aisleOf` answers with the aisle a
 * Store files a grocery's own name under, or null.
 *
 * How it is measured is part of what makes a group because a group states one total:
 * 300 g heavy cream and a heavy cream with no measure are two things to buy,
 * and "301 g" is a quantity neither line asked for.
 */
export function groupGroceriesByIngredient(
  groceries: GroceryDto[],
  getRecipeNameForGrocery: (grocery: GroceryDto) => string | null,
  customUnits?: UnitsMap,
  aisleOf: (grocery: GroceryDto) => string | null = noAisle
): Map<string | null, GroceryGroup[]> {
  const storeGroceries = new Map<string | null, GroceryDto[]>();

  for (const grocery of groceries) {
    const storeId = grocery.storeId ?? null;

    if (!storeGroceries.has(storeId)) {
      storeGroceries.set(storeId, []);
    }
    storeGroceries.get(storeId)!.push(grocery);
  }

  const result = new Map<string | null, GroceryGroup[]>();

  for (const [storeId, storeItems] of storeGroceries) {
    // Group by exact normalized name and unit family or unit, per aisle
    const nameGroups = new Map<
      string,
      {
        aisleId: string | null;
        normalizedName: string;
        measure: string;
        items: { grocery: GroceryDto; unit: string }[];
      }
    >();

    for (const grocery of storeItems) {
      const normalizedName = normalizeIngredientNameForGrouping(grocery.name);

      if (!normalizedName) continue;
      const aisleId = aisleOf(grocery);
      const { unit, measure } = groupingUnit(grocery.unit, customUnits);
      const key = `${aisleId ?? ""}|${normalizedName}|${measure}`;

      if (!nameGroups.has(key)) {
        nameGroups.set(key, { aisleId, normalizedName, measure, items: [] });
      }
      nameGroups.get(key)!.items.push({ grocery, unit });
    }

    const groups: GroceryGroup[] = [];

    for (const { aisleId, normalizedName, measure, items } of nameGroups.values()) {
      const sorted = [...items].sort((a, b) => bySortOrder(a.grocery, b.grocery));
      const sortedItems = sorted.map((item) => item.grocery);

      const sources: GroupedGrocerySource[] = sortedItems.map((grocery) => ({
        grocery,
        recipeName: getRecipeNameForGrocery(grocery),
      }));

      const firstItem = sortedItems[0];

      if (!firstItem) {
        continue;
      }

      // A line that states no amount stands for one of its own unit.
      const total = totalOf(
        sorted.map(({ grocery, unit }) => ({
          amount: shownAmount(grocery) ?? 1,
          unit,
        }))
      );

      const displayName = getDisplayName(firstItem.name);

      const allDone = sortedItems.every((g) => g.isDone);
      const anyDone = sortedItems.some((g) => g.isDone);

      const groupKey = `${storeId ?? "unsorted"}|${aisleId ?? ""}|${normalizedName}|${measure || "count"}`;

      groups.push({
        groupKey,
        displayName,
        normalizedName,
        normalizedUnit: total.unit,
        storeId,
        aisleId,
        totalAmount: total.amount,
        displayUnit: total.unit || null,
        sources,
        allDone,
        anyDone,
        primaryId: firstItem.id,
      });
    }

    groups.sort((a, b) => {
      const aOrder = a.sources[0]?.grocery.sortOrder ?? 0;
      const bOrder = b.sources[0]?.grocery.sortOrder ?? 0;

      return aOrder - bOrder;
    });

    result.set(storeId, groups);
  }

  return result;
}

function getDisplayName(name: string | null): string {
  if (!name) return "Unknown item";

  return stripBracketed(name).replace(/\s+/g, " ").trim() || "Unknown item";
}

/** Inline sources with amounts: "Recipe A (300g), Recipe B"; lines added by hand are named once,
 * amounts together ("Manual Items (2×, 1×)"), a line with no amount as the total counts it. */
export function formatInlineSourceBreakdown(
  sources: GroupedGrocerySource[],
  formatFn: (amount: number | null | undefined, unit: string | null | undefined) => string,
  manualLabel: string
): string {
  const named = (name: string, amounts: string[]) =>
    amounts.length > 0 ? `${name} (${amounts.join(", ")})` : name;
  const amountOf = (source: GroupedGrocerySource) =>
    formatFn(shownAmount(source.grocery), source.grocery.unit);
  const manual = sources.filter((source) => !source.recipeName);
  const entries = sources.flatMap((source) =>
    source.recipeName ? [named(source.recipeName, [amountOf(source)].filter(Boolean))] : []
  );

  if (manual.length > 0) {
    const amounts = manual.map((source) =>
      formatFn(shownAmount(source.grocery) ?? 1, source.grocery.unit)
    );

    entries.push(named(manualLabel, amounts.filter(Boolean)));
  }

  return entries.join(", ");
}
