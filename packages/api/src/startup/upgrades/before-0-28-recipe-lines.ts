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
import {
  fromOlderRelease,
  sizesOutside,
  unitFromOlderRelease,
  withSizeInName,
} from "@norish/shared/lib/ingredient-line";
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
  /** Only recipe lines whose unit is a size, moved into the name: lines a 0.28 RC stored itself. */
  sizesOnly?: boolean;
  onLine?: (line: PlannedLine) => void;
}

export interface LineUpgradeOutcome {
  recipeLinesRead: number;
  recipeLinesRewritten: number;
  /** Recipes whose write failed alone; the next boot retries them. */
  recipesSkipped: number;
  /** Recipes whose lines' text was written but whose foods or nutrition estimate could not be
   * brought up to date. */
  recipesFoodsOrEstimateFailed: number;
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
  const none = { read: 0, rewritten: 0 };
  const groceries = options.sizesOnly ? none : await upgradeUnits("groceries", units, options);
  const recurring = options.sizesOnly ? none : await upgradeUnits("recurring", units, options);

  return {
    recipeLinesRead: recipeLines.read,
    recipeLinesRewritten: recipeLines.rewritten,
    recipesSkipped: recipeLines.skipped,
    recipesFoodsOrEstimateFailed: recipeLines.foodsOrEstimateFailed,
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
  let foodsOrEstimateFailed = 0;
  // The other lines of a recipe with a size are read too, for the share keys they hold.
  const reread = (line: LineText) =>
    options.sizesOnly ? withSizeInName(line, units) : fromOlderRelease(line, units);
  const unitsIn = options.sizesOnly ? sizesOutside(units) : undefined;

  for (let after: StoredRecipeLine | null = null; ;) {
    const page = await listRecipeLinesAfter(after, BATCH_SIZE, unitsIn);

    if (page.length === 0) return { read, rewritten, skipped, foodsOrEstimateFailed };
    // A batch holds whole recipes, so each recipe's version goes up once.
    const last = page.at(-1)!.recipeId;
    const whole = page.length < BATCH_SIZE ? page : page.filter((line) => line.recipeId !== last);
    const batch = whole.length > 0 ? whole : await listRecipeLinesOf(last);
    const recipes = [...groupBy(batch, (line) => line.recipeId)].map(([recipeId, lines]) => ({
      recipeId,
      lines,
    }));

    read += batch.length;
    after = batch.at(-1)!;
    if (options.dryRun) {
      rewritten += await reportPlanned(batch, reread, options.onLine);
      continue;
    }
    // Stage 1: the text. A recipe that fails is skipped, and the version waits for the next boot.
    const text = await batchThenAlone(
      recipes,
      (some) => writeText(some, reread),
      "Upgrading a recipe's lines failed"
    );

    skipped += text.failed;
    rewritten += text.done.reduce((sum, recipe) => sum + recipe.done.length, 0);
    for (const line of text.done.flatMap((recipe) => recipe.done)) options.onLine?.(line);
    // Stage 2: the foods and nutrition estimate of the rows stage 1 wrote. A later boot has nothing
    // left to plan for these lines, so a failure here does not hold the version back.
    const foods = await batchThenAlone(
      text.done.filter((recipe) => recipe.done.length > 0),
      readFoodsAgain,
      "Updating a recipe's foods or nutrition estimate after its lines were upgraded failed"
    );

    foodsOrEstimateFailed += foods.failed;
  }
}

/** An error as the log may hold it: its class and database code, never its message, which for a
 * failed query holds the query's parameters, line text among them. */
export function errorFields(error: unknown): { error: string; code?: string } {
  const codeOf = (value: unknown) =>
    value instanceof Object && "code" in value && typeof value.code === "string"
      ? value.code
      : undefined;
  const code = codeOf(error instanceof Error ? error.cause : undefined) ?? codeOf(error);

  return {
    error: error instanceof Error ? error.constructor.name : typeof error,
    ...(code ? { code } : {}),
  };
}

/** `run` on every recipe at once; where that fails, on one recipe at a time, so one holds up no other. */
async function batchThenAlone<R extends { recipeId: string }, T>(
  recipes: readonly R[],
  run: (recipes: readonly R[]) => Promise<T[]>,
  failed: string
): Promise<{ done: T[]; failed: number }> {
  if (recipes.length === 0) return { done: [], failed: 0 };
  try {
    return { done: await run(recipes), failed: 0 };
  } catch (error) {
    if (recipes.length === 1) {
      log.warn({ recipeId: recipes[0]!.recipeId, ...errorFields(error) }, failed);

      return { done: [], failed: 1 };
    }
    log.warn({ recipes: recipes.length, ...errorFields(error) }, `${failed} for a batch`);
  }
  const done: T[] = [];
  let count = 0;

  for (const recipe of recipes) {
    const one = await batchThenAlone([recipe], run, failed);

    done.push(...one.done);
    count += one.failed;
  }

  return { done, failed: count };
}

const amountOf = (stored: string | null) => (stored === null ? null : Number(stored));

/** The batch's lines this release stores otherwise, as `read` reads them. */
function plan(
  batch: readonly StoredRecipeLine[],
  read: (line: LineText) => LineText
): PlannedLine[] {
  return batch.flatMap((line) => {
    const before: LineText = {
      amount: amountOf(line.amount),
      amountMax: amountOf(line.amountMax),
      unit: line.unit,
      name: line.name,
    };
    const after = read(before);

    return after === before ? [] : [{ recipeId: line.recipeId, lineId: line.id, before, after }];
  });
}

/** A line's stored row with its new name and unit. */
const withNewText = (line: StoredRecipeLine, after: LineText): StoredRecipeLine => ({
  ...line,
  name: after.name,
  unit: after.unit,
});

/** A dry run: each change and the foods its new text resolves to, writing nothing. */
async function reportPlanned(
  batch: readonly StoredRecipeLine[],
  read: (line: LineText) => LineText,
  onLine: LineUpgradeOptions["onLine"]
): Promise<number> {
  const planned = plan(batch, read);
  const stored = new Map(batch.map((line) => [line.id, line]));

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

/** A recipe's lines as read, the changes stage 1 wrote, and the foods its lines had before. */
interface WrittenRecipe {
  recipeId: string;
  lines: readonly StoredRecipeLine[];
  done: PlannedLine[];
  foodsBefore: ReadonlyMap<string, RecipeLineAlias>;
}

/** Stage 1, one transaction: each planned line's text where the row still holds what was read,
 * each recipe's version, and the shares copied to the new text's keys. */
async function writeText(
  recipes: readonly { recipeId: string; lines: readonly StoredRecipeLine[] }[],
  read: (line: LineText) => LineText
): Promise<WrittenRecipe[]> {
  const batch = recipes.flatMap((recipe) => recipe.lines);
  const planned = plan(batch, read);

  if (planned.length === 0) return [];
  const stored = new Map(batch.map((line) => [line.id, line]));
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
          to: keysOf(withNewText(stored.get(lineId)!, after), foodsBefore.get(lineId)),
          singleFood: foodsBefore.get(lineId)?.foods.length === 1,
        },
      })),
      held
    )
  );

  return recipes.map(({ recipeId, lines }) => ({
    recipeId,
    lines,
    done: planned.filter((line) => line.recipeId === recipeId && written.has(line.lineId)),
    foodsBefore,
  }));
}

/** Stage 2: the foods of exactly the rows stage 1 wrote, read from their new text, and any share
 * stage 1 placed under a now-unused key removed. */
async function readFoodsAgain(recipes: readonly WrittenRecipe[]): Promise<WrittenRecipe[]> {
  const done = recipes.flatMap((recipe) => recipe.done);
  const stored = new Map(recipes.flatMap((recipe) => recipe.lines).map((line) => [line.id, line]));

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
  await dropUnusedShares(recipes);

  return [...recipes];
}

const sameKeys = (a: readonly string[], b: readonly string[]) =>
  a.length === b.length && a.every((key, index) => key === b[index]);

/** Remove any share stage 1 placed under a key no line of the recipe has after the re-read. */
async function dropUnusedShares(recipes: readonly WrittenRecipe[]) {
  const done = recipes.flatMap((recipe) => recipe.done);
  const foodsBefore = new Map(
    recipes.flatMap((recipe) =>
      recipe.lines.map((line) => [line.id, recipe.foodsBefore.get(line.id)] as const)
    )
  );
  const foodsAfter = await findRecipeLineAliases(
    done.map((line) => line.lineId),
    null
  );
  const now = new Map(
    recipes.flatMap((recipe) =>
      recipe.lines.map((line) => {
        const planned = recipe.done.find((one) => one.lineId === line.id);

        return [line.id, planned ? withNewText(line, planned.after) : line] as const;
      })
    )
  );
  const changed = done.flatMap(({ lineId }) => {
    const from = keysOf(now.get(lineId)!, foodsBefore.get(lineId));
    const to = keysOf(now.get(lineId)!, foodsAfter.get(lineId));

    return sameKeys(from, to) ? [] : [{ lineId, shares: { from, to, singleFood: false } }];
  });

  if (changed.length === 0) return;
  const changedIds = new Set(changed.map((line) => line.lineId));
  const held = keysByRecipe(
    [...now.values()].filter((line) => !changedIds.has(line.id)),
    (line) => keysOf(line, foodsAfter.get(line.id) ?? foodsBefore.get(line.id))
  );

  await copyRecipeShares(
    new Map(
      [...groupBy(changed, ({ lineId }) => now.get(lineId)!.recipeId)].map(([recipeId, lines]) => [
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
