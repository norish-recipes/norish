import type { UnitsMap } from "@norish/config/zod/server-config";
import type { IngredientRef, RecipeLineAlias } from "@norish/db/repositories/ingredient-aliases";
import type { StoredRecipeLine, UnitTable } from "@norish/db/repositories/upgrades";
import type { IngredientLine } from "@norish/shared/lib/ingredient-line";
import { findRecipeLineAliases } from "@norish/db/repositories/ingredient-aliases";
import {
  copyRecipeShares,
  listRecipeLinesAfter,
  listRecipeLinesOf,
  listUnitsAfter,
  writeUpgradedRecipeLines,
  writeUpgradedUnits,
} from "@norish/db/repositories/upgrades";
import { getUnits } from "@norish/shared-server/config/server-config-loader";
import { resolveAgain } from "@norish/shared-server/ingredients/resolve-again";
import { knownLineFoods } from "@norish/shared-server/ingredients/resolver";
import { dbLogger as log } from "@norish/shared-server/logger";
import { groupBy } from "@norish/shared/lib/group-by";
import { fromOlderRelease, unitFromOlderRelease } from "@norish/shared/lib/ingredient-line";
import { lineMeaning } from "@norish/shared/lib/ingredient-text";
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
  /** Recipes whose write failed alone; the next boot retries them. */
  recipesSkipped: number;
  groceriesRead: number;
  groceriesRewritten: number;
  recurringRead: number;
  recurringRewritten: number;
}

/**
 * Lines older releases stored with their unit in the name, or an old unit id, as this release stores
 * them (`fromOlderRelease`), a batch of recipes at a time; grocery and recurring units as today's ids.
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
    recipesSkipped: recipeLines.skipped,
    groceriesRead: groceries.read,
    groceriesRewritten: groceries.rewritten,
    recurringRead: recurring.read,
    recurringRewritten: recurring.rewritten,
  };
}

async function upgradeAllRecipeLines(units: UnitsMap, options: LineUpgradeOptions) {
  let read = 0;
  let rewritten = 0;
  let skipped = 0;

  for (let after: StoredRecipeLine | null = null; ;) {
    const page = await listRecipeLinesAfter(after, BATCH_SIZE);

    if (page.length === 0) return { read, rewritten, skipped };
    // A batch holds whole recipes, so each recipe's version goes up once.
    const last = page.at(-1)!.recipeId;
    const whole = page.length < BATCH_SIZE ? page : page.filter((line) => line.recipeId !== last);
    const batch = whole.length > 0 ? whole : await listRecipeLinesOf(last);

    read += batch.length;
    try {
      rewritten += await upgradeBatch(batch, units, options);
    } catch {
      // One recipe at a time, so one that fails holds up no other.
      for (const [recipeId, lines] of groupBy(batch, (line) => line.recipeId)) {
        try {
          rewritten += await upgradeBatch(lines, units, options);
        } catch (error) {
          skipped += 1;
          log.warn(
            { recipeId, error: (error as Error).message },
            "Upgrading a recipe's lines failed"
          );
        }
      }
    }
    after = batch.at(-1)!;
  }
}

const amountOf = (stored: string | null) => (stored === null ? null : Number(stored));

/** The batch's lines this release stores otherwise. */
function plan(batch: readonly StoredRecipeLine[], units: UnitsMap): PlannedLine[] {
  return batch.flatMap((line) => {
    const before: LineText = {
      amount: amountOf(line.amount),
      amountMax: amountOf(line.amountMax),
      unit: line.unit,
      name: line.name,
    };
    const after = fromOlderRelease(before, units);

    return after === before ? [] : [{ recipeId: line.recipeId, lineId: line.id, before, after }];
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
  const rewrite = (lineId: string, after: LineText) => ({
    ...stored.get(lineId)!,
    name: after.name,
    unit: after.unit,
  });

  if (dryRun) {
    for (const [householdId, held] of groupBy(
      planned,
      (line) => stored.get(line.lineId)!.householdId
    )) {
      const foods = await knownLineFoods(
        held.map(({ lineId, after }) =>
          lineMeaning({ text: after.name, amount: stored.get(lineId)!.amount })
        ),
        householdId
      );

      held.forEach((line, index) => onLine?.({ ...line, foods: foods[index]?.foods ?? [] }));
    }

    return planned.length;
  }

  // Text first, guarded: foods are read again only for a line whose text was written.
  const foodsBefore = await findRecipeLineAliases(
    batch.map((line) => line.id),
    null
  );
  const plannedIds = new Set(planned.map((line) => line.lineId));
  const held = keysByRecipe(
    batch.filter((line) => !plannedIds.has(line.id)),
    (line) => keysOf(line, foodsBefore.get(line.id))
  );
  const written = new Set(
    await writeUpgradedRecipeLines(
      planned.map(({ lineId, after }) => ({
        before: stored.get(lineId)!,
        name: after.name,
        unit: after.unit,
        amountMax: after.amountMax === null ? null : String(after.amountMax),
        shares: {
          from: keysOf(stored.get(lineId)!, foodsBefore.get(lineId)),
          to: keysOf(rewrite(lineId, after), foodsBefore.get(lineId)),
        },
      })),
      held
    )
  );
  const done = planned.filter((line) => written.has(line.lineId));

  await resolveAgain(
    {
      lines: done.map(({ lineId, after }) => ({
        id: lineId,
        name: after.name,
        amount: stored.get(lineId)!.amount,
        householdId: stored.get(lineId)!.householdId,
      })),
      groceries: [],
      recurring: [],
    },
    "upgrade",
    { refine: true }
  );
  await followFoods(batch, done, foodsBefore, rewrite);
  for (const line of done) onLine?.(line);

  return done.length;
}

/** Copy the shares of each written line whose foods the re-read changed to its new keys. */
async function followFoods(
  batch: readonly StoredRecipeLine[],
  done: readonly PlannedLine[],
  foodsBefore: ReadonlyMap<string, RecipeLineAlias>,
  rewrite: (lineId: string, after: LineText) => StoredRecipeLine
) {
  const foodsAfter = await findRecipeLineAliases(
    done.map((line) => line.lineId),
    null
  );
  const now = new Map(
    batch.map((line) => {
      const planned = done.find((one) => one.lineId === line.id);

      return [line.id, planned ? rewrite(line.id, planned.after) : line];
    })
  );
  const moved = done.flatMap(({ lineId }) => {
    const from = keysOf(now.get(lineId)!, foodsBefore.get(lineId));
    const to = keysOf(now.get(lineId)!, foodsAfter.get(lineId));

    return from.join() === to.join() ? [] : [{ lineId, shares: { from, to } }];
  });

  if (moved.length === 0) return;
  const movedIds = new Set(moved.map((line) => line.lineId));
  const held = keysByRecipe(
    [...now.values()].filter((line) => !movedIds.has(line.id)),
    (line) => keysOf(line, foodsAfter.get(line.id) ?? foodsBefore.get(line.id))
  );

  await copyRecipeShares(
    new Map(
      [...groupBy(moved, ({ lineId }) => now.get(lineId)!.recipeId)].map(([recipeId, lines]) => [
        recipeId,
        { copies: lines.map((line) => line.shares), held: held.get(recipeId) ?? new Set() },
      ])
    )
  );
}

/** Each recipe's lines' share keys. */
function keysByRecipe(
  lines: readonly StoredRecipeLine[],
  keys: (line: StoredRecipeLine) => string[]
): Map<string, Set<string>> {
  const byRecipe = new Map<string, Set<string>>();

  for (const line of lines) {
    const set = byRecipe.get(line.recipeId) ?? new Set<string>();

    for (const key of keys(line)) set.add(key);
    byRecipe.set(line.recipeId, set);
  }

  return byRecipe;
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
