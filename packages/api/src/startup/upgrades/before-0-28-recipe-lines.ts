import type { UnitsMap } from "@norish/config/zod/server-config";
import type { IngredientRef, RecipeLineAlias } from "@norish/db/repositories/ingredient-aliases";
import type { StoredRecipeLine, UnitTable } from "@norish/db/repositories/upgrades";
import type { IngredientLine } from "@norish/shared/lib/ingredient-line";
import { findRecipeLineAliases } from "@norish/db/repositories/ingredient-aliases";
import {
  listRecipeLinesAfter,
  listRecipeLinesOf,
  listUnitsAfter,
  writeUpgradedRecipeLines,
  writeUpgradedUnits,
} from "@norish/db/repositories/upgrades";
import { getUnits } from "@norish/shared-server/config/server-config-loader";
import { resolveAgain } from "@norish/shared-server/ingredients/resolve-again";
import { knownLineFoods } from "@norish/shared-server/ingredients/resolver";
import { groupBy } from "@norish/shared/lib/group-by";
import { fromOlderRelease, unitFromOlderRelease } from "@norish/shared/lib/ingredient-line";
import { lineMeaning, lineNamesNoFood } from "@norish/shared/lib/ingredient-text";
import { lineKey, nutritionLinesOf } from "@norish/shared/lib/recipe-nutrition";

const BATCH_SIZE = 500;

type LineText = Pick<IngredientLine, "amount" | "amountMax" | "unit" | "name">;

/** A text change the upgrade makes, or in a dry run would make, and the foods the new text reads. */
export interface PlannedLine {
  recipeId: string;
  lineId: string;
  before: LineText;
  after: LineText;
  /** Dry run only: the foods the new text resolves to in the recipe's household, minting none. */
  foods?: readonly IngredientRef[];
}

export interface LineUpgradeOptions {
  /** Report each change and write nothing. */
  dryRun?: boolean;
  onLine?: (line: PlannedLine) => void;
}

export interface LineUpgradeOutcome {
  recipeLinesRead: number;
  recipeLinesRewritten: number;
  groceriesRead: number;
  groceriesRewritten: number;
  recurringRead: number;
  recurringRewritten: number;
}

/**
 * Lines older releases stored with their unit in the name, or an old unit id, as this release stores
 * them (`fromOlderRelease`): recipe lines a batch at a time, each re-resolved asking no AI with its
 * AI nutrition share moved to its new key; grocery and recurring units mapped to today's ids.
 */
export async function upgradeRecipeLines(
  options: LineUpgradeOptions = {}
): Promise<LineUpgradeOutcome> {
  const units = await getUnits();
  const recipeLines = await upgradeAllRecipeLines(units, options);
  const groceries = await upgradeUnits("groceries", units, options);
  const recurring = await upgradeUnits("recurring", units, options);

  return {
    recipeLinesRead: recipeLines.read,
    recipeLinesRewritten: recipeLines.rewritten,
    groceriesRead: groceries.read,
    groceriesRewritten: groceries.rewritten,
    recurringRead: recurring.read,
    recurringRewritten: recurring.rewritten,
  };
}

async function upgradeAllRecipeLines(units: UnitsMap, options: LineUpgradeOptions) {
  let read = 0;
  let rewritten = 0;

  for (let after: StoredRecipeLine | null = null; ;) {
    const page = await listRecipeLinesAfter(after, BATCH_SIZE);

    if (page.length === 0) return { read, rewritten };
    // A batch holds whole recipes, so each recipe's version goes up once.
    const last = page.at(-1)!.recipeId;
    const whole = page.length < BATCH_SIZE ? page : page.filter((line) => line.recipeId !== last);
    const batch = whole.length > 0 ? whole : await listRecipeLinesOf(last);

    read += batch.length;
    rewritten += await upgradeBatch(batch, units, options);
    after = batch.at(-1)!;
  }
}

const amountOf = (stored: string | null) => (stored === null ? null : Number(stored));

/** The batch's lines this release stores otherwise, never one whose text would name a food it
 * didn't, or none where it did. */
function plan(batch: readonly StoredRecipeLine[], units: UnitsMap): PlannedLine[] {
  return batch.flatMap((line) => {
    const before: LineText = {
      amount: amountOf(line.amount),
      amountMax: amountOf(line.amountMax),
      unit: line.unit,
      name: line.name,
    };
    const after = fromOlderRelease(before, units);

    if (
      after === before ||
      lineNamesNoFood({ text: before.name, amount: before.amount }) !==
        lineNamesNoFood({ text: after.name, amount: after.amount })
    ) {
      return [];
    }

    return [{ recipeId: line.recipeId, lineId: line.id, before, after }];
  });
}

async function upgradeBatch(
  batch: readonly StoredRecipeLine[],
  units: UnitsMap,
  { dryRun = false, onLine }: LineUpgradeOptions
): Promise<number> {
  const planned = plan(batch, units);

  if (planned.length === 0) return 0;
  const stored = new Map(batch.map((line) => [line.id, line]));
  const rows = planned.map(({ lineId, after }) => {
    const line = stored.get(lineId)!;

    return {
      id: lineId,
      name: after.name,
      amount: line.amount,
      unit: after.unit,
      householdId: line.householdId,
    };
  });

  if (dryRun) {
    for (const [householdId, held] of groupBy(rows, (row) => row.householdId)) {
      const foods = await knownLineFoods(
        held.map((row) =>
          lineMeaning({ text: row.name, amount: row.amount, unit: row.unit }, units)
        ),
        householdId
      );

      held.forEach((row, index) => {
        const line = planned.find((one) => one.lineId === row.id)!;

        onLine?.({ ...line, foods: foods[index]?.foods ?? [] });
      });
    }

    return planned.length;
  }

  const ids = planned.map((line) => line.lineId);
  const foodsBefore = await findRecipeLineAliases(ids, null);

  // Foods first: a run that stops before the text write reads the same rewrite again next boot.
  await resolveAgain({ lines: rows, groceries: [], recurring: [] }, "upgrade", { refine: true });
  const foodsAfter = await findRecipeLineAliases(ids, null);
  const written = await writeUpgradedRecipeLines(
    planned.map(({ lineId, after }) => {
      const line = stored.get(lineId)!;
      const from = keysOf(line, foodsBefore.get(lineId));
      const to = keysOf({ ...line, name: after.name, unit: after.unit }, foodsAfter.get(lineId));

      return {
        before: line,
        name: after.name,
        unit: after.unit,
        amountMax: after.amountMax === null ? null : String(after.amountMax),
        moves: from.flatMap((key, index) => (to[index] ? [[key, to[index]] as const] : [])),
      };
    })
  );

  if (onLine) {
    const done = new Set(written);

    for (const line of planned) if (done.has(line.lineId)) onLine(line);
  }

  return written.length;
}

/** The keys a line's AI nutrition shares are stored under, one per food it is counted by (`lineKey`). */
function keysOf(
  line: Pick<StoredRecipeLine, "id" | "name" | "amount" | "unit">,
  alias: RecipeLineAlias | undefined
): string[] {
  const foods = alias?.foods ?? [];

  return nutritionLinesOf(
    {
      servings: null,
      systemUsed: "metric",
      calories: null,
      fat: null,
      carbs: null,
      protein: null,
      recipeIngredients: [
        {
          id: line.id,
          ingredientName: line.name,
          ingredientId: foods[0]?.ingredientId ?? null,
          amount: line.amount,
          unit: line.unit,
          systemUsed: "metric",
          joined: alias?.joined ?? null,
          foods: foods.map((food) => ({ ingredientId: food.ingredientId, name: "" })),
        },
      ],
    },
    {}
  ).map(lineKey);
}

/** Grocery or recurring-grocery units older releases stored as a word or an old id, as today's id. */
async function upgradeUnits(
  table: UnitTable,
  units: UnitsMap,
  { dryRun = false }: LineUpgradeOptions
) {
  let read = 0;
  let rewritten = 0;

  for (let afterId: string | null = null; ;) {
    const batch = await listUnitsAfter(table, afterId, BATCH_SIZE);

    if (batch.length === 0) return { read, rewritten };
    const changed = batch.flatMap(({ id, unit: before }) => {
      const unit = unitFromOlderRelease(before, units);

      return unit && unit !== before ? [{ id, before, unit }] : [];
    });

    read += batch.length;
    rewritten += dryRun ? changed.length : await writeUpgradedUnits(table, changed);
    afterId = batch.at(-1)!.id;
  }
}
