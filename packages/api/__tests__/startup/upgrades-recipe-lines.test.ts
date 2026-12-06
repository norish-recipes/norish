// @vitest-environment node
/**
 * Lines older releases stored with their unit in the name, or an old unit id, against a real
 * database: rewritten once as this release stores them, their foods and AI shares following.
 */
import { asc, eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import type { UnitsMap } from "@norish/config/zod/server-config";
import type * as Upgrades from "@norish/db/repositories/upgrades";
import type * as ResolveAgain from "@norish/shared-server/ingredients/resolve-again";
import type * as Logger from "@norish/shared-server/logger";
import { cleanUpCatalogueOnBoot } from "@norish/api/startup/clean-up-catalogue";
import { upgradeLinesFromOlderReleases } from "@norish/api/startup/upgrades";
import { upgradeRecipeLines } from "@norish/api/startup/upgrades/before-0-28-recipe-lines";
import defaultUnits from "@norish/config/units.default.json";
import {
  clearTestSeedState,
  createTestRecipe,
  getTestDb,
  householdIdOf,
  insertTestRecipeLine,
  readTestSpellingByFold,
  testLineFoodNames,
} from "@norish/db/__tests__/helpers/db-test-helpers";
import { RepositoryTestBase } from "@norish/db/__tests__/helpers/repository-test-base";
import { findRecipeLineAliases } from "@norish/db/repositories/ingredient-aliases";
import { applyIngredientSeed } from "@norish/db/repositories/ingredient-seed";
import { listRecipeLinesOf, writeUpgradedRecipeLines } from "@norish/db/repositories/upgrades";
import * as schema from "@norish/db/schema";
import { seedEntry } from "@norish/shared-server/__tests__/helpers/seed-entries";
import { forgetSpellingRules } from "@norish/shared-server/ingredients/resolver";
import {
  readIngredientSeedState,
  SEED_CORRECTIONS_VERSION,
  updateIngredientSeedState,
} from "@norish/shared-server/ingredients/seed/catalogue-seed";
import { JUNK_SEED_VERSION } from "@norish/shared-server/ingredients/seed/junk-pile";
import { parseIngredientLine } from "@norish/shared/lib/ingredient-line";
import {
  lineKey,
  nutritionLinesOf,
  seasoningPhrases,
  workOutNutrition,
} from "@norish/shared/lib/recipe-nutrition";
import { ingredientAliasFold } from "@norish/shared/lib/spelling-keys";

const writes = vi.hoisted(() => ({
  failFrom: 0,
  calls: 0,
  failRecipe: null as string | null,
  beforeWrite: null as (() => Promise<void>) | null,
  failWith: null as Error | null,
  /** Line ids whose re-read of foods fails, or "first" for the first re-read only. */
  failResolve: null as Set<string> | "first" | null,
  resolveCalls: 0,
  /** Recipe ids whose post-resolve share update fails. */
  failShares: null as Set<string> | null,
}));

const logged = vi.hoisted(() => [] as unknown[][]);

// Every logger records what it is handed, so a test can read the boot log.
vi.mock("@norish/shared-server/logger", async (importOriginal) => {
  const actual = await importOriginal<typeof Logger>();
  const recorder = (): object => ({
    ...Object.fromEntries(
      ["trace", "debug", "info", "warn", "error", "fatal"].map((level) => [
        level,
        (...args: unknown[]) => logged.push([level, ...args]),
      ])
    ),
    child: () => recorder(),
  });

  return {
    ...Object.fromEntries(
      Object.entries(actual).map(([name, value]) => [
        name,
        value && typeof value === "object" && "child" in value ? recorder() : value,
      ])
    ),
    createLogger: () => recorder(),
  };
});

// The real re-read of foods, made to fail after the text is committed.
vi.mock("@norish/shared-server/ingredients/resolve-again", async (importOriginal) => {
  const actual = await importOriginal<typeof ResolveAgain>();

  return {
    ...actual,
    resolveAgain: async (...args: Parameters<typeof actual.resolveAgain>) => {
      writes.resolveCalls += 1;
      const fail = writes.failResolve;

      if (fail === "first" && writes.resolveCalls === 1) throw new Error("resolver stopped");
      if (fail instanceof Set && args[0].lines.some((line) => fail.has(line.id))) {
        throw new Error("this recipe's foods fail");
      }

      return await actual.resolveAgain(...args);
    },
  };
});

/** Everything logged, errors with their message, stack and cause. */
function loggedText(): string {
  const text = (value: unknown): string =>
    value instanceof Error
      ? `${value.name} ${value.message} ${value.stack} ${text(value.cause)}`
      : (JSON.stringify(value, (_key, inner: unknown) =>
          inner instanceof Error ? text(inner) : inner
        ) ?? "");

  return logged.map((call) => call.map(text).join(" ")).join("\n");
}

// A pass that changed rows announces it; no Valkey runs here.
vi.mock("@norish/shared-server/ingredients/changes", () => ({
  realtimeIngredientChanges: { changed: vi.fn() },
}));

// The real repository, made to fail from one call on to stand in for a server dying mid-pass.
vi.mock("@norish/db/repositories/upgrades", async (importOriginal) => {
  const actual = await importOriginal<typeof Upgrades>();

  return {
    ...actual,
    writeUpgradedRecipeLines: async (
      ...args: Parameters<typeof actual.writeUpgradedRecipeLines>
    ) => {
      writes.calls += 1;
      if (writes.failFrom > 0 && writes.calls >= writes.failFrom) throw new Error("server stopped");
      if (args[0].some((line) => line.before.recipeId === writes.failRecipe)) {
        throw writes.failWith ?? new Error("this recipe fails");
      }
      await writes.beforeWrite?.();

      return await actual.writeUpgradedRecipeLines(...args);
    },
    copyRecipeShares: async (...args: Parameters<typeof actual.copyRecipeShares>) => {
      const fail = writes.failShares;

      if (fail && [...args[0].keys()].some((recipeId) => fail.has(recipeId))) {
        throw new Error("this recipe's shares fail");
      }

      return await actual.copyRecipeShares(...args);
    },
  };
});

// A batch is 500 lines, written and re-read for real: seconds of database work, more under load.
const BATCH_TEST_TIMEOUT = 30_000;

describe("the upgrade of ingredient lines from before 0.28", () => {
  const testBase = new RepositoryTestBase("test_upgrade_recipe_lines");

  let userId: string;
  let householdId: string;

  beforeAll(async () => {
    await testBase.setup();
  });

  beforeEach(async () => {
    const [user] = await testBase.beforeEachTest();

    userId = user.id;
    householdId = await householdIdOf(userId);
    writes.calls = 0;
    writes.failFrom = 0;
    writes.failRecipe = null;
    writes.beforeWrite = null;
    writes.failWith = null;
    writes.failResolve = null;
    writes.resolveCalls = 0;
    writes.failShares = null;
    logged.length = 0;
    forgetSpellingRules();
    await clearTestSeedState();
    await applyIngredientSeed([
      seedEntry("en:oyster-sauce", "oyster sauce", "Austernsauce"),
      seedEntry("en:oil", "oil", "Öl"),
      seedEntry("en:cherry-tomatoes", "cherry tomatoes", "cherrytomaten"),
      seedEntry("en:milk", "milk", "Milch"),
      seedEntry("en:salt", "salt", "Salz"),
      seedEntry("en:pepper", "pepper", "Pfeffer"),
      seedEntry("en:sugar", "sugar", "Zucker"),
    ]);
  });

  afterAll(async () => {
    await testBase.teardown();
  });

  async function aliasOf(spelling: string) {
    const alias = await readTestSpellingByFold(ingredientAliasFold(spelling));

    if (!alias) throw new Error(`No spelling ${spelling}`);

    return alias;
  }

  async function line(
    recipeId: string,
    amount: string | null,
    unit: string | null,
    name: string,
    food?: string
  ) {
    return await insertTestRecipeLine(
      { recipeId, amount, unit, name, order: "0" },
      food ? [(await aliasOf(food)).id] : []
    );
  }

  async function lineNow(id: string) {
    const [row] = await getTestDb()
      .select()
      .from(schema.recipeIngredients)
      .where(eq(schema.recipeIngredients.id, id));

    return row!;
  }

  async function recipeNow(id: string) {
    const [row] = await getTestDb().select().from(schema.recipes).where(eq(schema.recipes.id, id));

    return row!;
  }

  /** An instance at `upgradesVersion`, its seed corrections and junk pile in unless told otherwise. */
  async function instanceAt(upgradesVersion: number, { seedCurrent = true } = {}) {
    await updateIngredientSeedState({
      upgradesVersion,
      correctionsVersion: SEED_CORRECTIONS_VERSION - (seedCurrent ? 0 : 1),
      junkSeedVersion: JUNK_SEED_VERSION,
    });
  }

  const share = (key: string, calories = 10) => ({ key, calories, fat: 1, carbs: 1, protein: 1 });

  async function estimate(recipeId: string, keys: ReturnType<typeof share>[]) {
    await getTestDb().insert(schema.recipeNutritionEstimates).values({ recipeId, lines: keys });
  }

  async function sharesOf(recipeId: string) {
    const [row] = await getTestDb()
      .select()
      .from(schema.recipeNutritionEstimates)
      .where(eq(schema.recipeNutritionEstimates.recipeId, recipeId));

    return row?.lines ?? null;
  }

  async function foodOf(spelling: string) {
    return (await aliasOf(spelling)).ingredientId;
  }

  /** The recipe's lines as nutrition reads them. */
  async function nutritionLinesNow(recipeId: string) {
    const lines = await listRecipeLinesOf(recipeId);
    const foods = await findRecipeLineAliases(
      lines.map((one) => one.id),
      null
    );
    const recipe = {
      servings: null,
      systemUsed: "metric" as const,
      calories: null,
      fat: null,
      carbs: null,
      protein: null,
      recipeIngredients: lines.map((one) => ({
        id: one.id,
        ingredientName: one.name,
        ingredientId: foods.get(one.id)?.foods[0]?.ingredientId ?? null,
        amount: one.amount,
        unit: one.unit,
        systemUsed: "metric" as const,
        joined: foods.get(one.id)?.joined ?? null,
        foods: (foods.get(one.id)?.foods ?? []).map((food) => ({
          ingredientId: food.ingredientId,
          name: "",
        })),
      })),
    };
    return nutritionLinesOf(recipe, {});
  }

  /** The recipe's calories as the page works them out: no food has numbers, so only shares count. */
  async function caloriesOf(recipeId: string) {
    const worked = workOutNutrition({
      lines: await nutritionLinesNow(recipeId),
      servings: null,
      nutrition: new Map(),
      seasoning: seasoningPhrases(defaultUnits),
      estimate: { lines: (await sharesOf(recipeId)) ?? [] },
    });

    return worked.perServing?.calories ?? 0;
  }

  /** Every row of each table the upgrade writes or reads foods into, in a fixed order. */
  async function snapshot() {
    const db = getTestDb();

    return {
      recipes: await db.select().from(schema.recipes).orderBy(asc(schema.recipes.id)),
      lines: await db
        .select()
        .from(schema.recipeIngredients)
        .orderBy(asc(schema.recipeIngredients.id)),
      lineFoods: await db
        .select()
        .from(schema.recipeIngredientFoods)
        .orderBy(
          asc(schema.recipeIngredientFoods.recipeIngredientId),
          asc(schema.recipeIngredientFoods.position)
        ),
      estimates: await db
        .select()
        .from(schema.recipeNutritionEstimates)
        .orderBy(asc(schema.recipeNutritionEstimates.recipeId)),
      groceries: await db.select().from(schema.groceries).orderBy(asc(schema.groceries.id)),
      recurring: await db
        .select()
        .from(schema.recurringGroceries)
        .orderBy(asc(schema.recurringGroceries.id)),
      ingredients: await db.select().from(schema.ingredients).orderBy(asc(schema.ingredients.id)),
      aliases: await db
        .select()
        .from(schema.ingredientAliases)
        .orderBy(asc(schema.ingredientAliases.id)),
    };
  }

  async function addGrocery(unit: string | null, name: string) {
    const [row] = await getTestDb()
      .insert(schema.groceries)
      .values({ householdId, userId, name, unit, amount: "2" })
      .returning();

    return row!;
  }

  async function addRecurring(unit: string | null, name: string) {
    const [row] = await getTestDb()
      .insert(schema.recurringGroceries)
      .values({
        householdId,
        userId,
        name,
        unit,
        amount: "1",
        recurrenceRule: "week",
        recurrenceInterval: 1,
        nextPlannedFor: "2026-12-10",
      })
      .returning();

    return row!;
  }

  it("rewrites the lines the readers read a unit from, and leaves the rest as stored", async () => {
    const recipe = await createTestRecipe(userId);
    const cases = [
      [
        ["1.000", null, "EL Austernsauce"],
        ["1.000", null, "tablespoon", "Austernsauce"],
      ],
      [
        ["1.000", null, "-2 EL Öl"],
        ["1.000", "2.000", "tablespoon", "Öl"],
      ],
      [
        ["150.000", null, "GR CHERRYTOMATEN"],
        ["150.000", null, "gram", "CHERRYTOMATEN"],
      ],
      [
        ["1.000", null, "ltr Milch"],
        ["1.000", null, "liter", "Milch"],
      ],
      [
        [null, null, "n. B. Salz"],
        [null, null, "to_taste", "Salz"],
      ],
      [
        ["2.000", "el", "Öl"],
        ["2.000", null, "tablespoon", "Öl"],
      ],
      [
        ["1.000", null, "EL Öl (0,5 l)"],
        ["1.000", null, "tablespoon", "Öl (0,5 l)"],
      ],
      [
        ["2.000", "large", "eggs"],
        ["2.000", null, null, "large eggs"],
      ],
      [
        ["2.000", "Large", "eggs"],
        ["2.000", null, null, "Large eggs"],
      ],
      [
        ["1.000", "large", "pinch salt"],
        ["1.000", null, "generous_pinch", "salt"],
      ],
      [["2.000", "large", "# Sauce"], null],
      [[null, null, "# 1. Für den Teig"], null],
      [["1.000", null, ". Für den Teig:"], null],
      [["500.000", null, "Weizenmehl Type 405"], null],
      [["1.000", null, "2% milk"], null],
      [["2.000", null, "m.-große Knoblauchzehe(n)"], null],
      [[null, null, "tbsp Olivenöl"], null],
      [["1.000", null, "EL Öl\nund mehr"], null],
      [["2.000", "Trays", "eggs"], null],
    ] as const;
    const rows = [];

    for (const [[amount, unit, name]] of cases)
      rows.push(await line(recipe.id, amount, unit, name));

    await upgradeRecipeLines();

    for (const [index, [stored, expected]] of cases.entries()) {
      const now = await lineNow(rows[index]!.id);
      const [amount, amountMax, unit, name] = expected ?? [stored[0], null, stored[1], stored[2]];

      expect({
        amount: now.amount,
        amountMax: now.amountMax,
        unit: now.unit,
        name: now.name,
      }).toEqual({
        amount,
        amountMax,
        unit,
        name,
      });
    }
  });

  it("raises the recipe's version once, and changes no other column of the line or recipe", async () => {
    const recipe = await createTestRecipe(userId);
    const first = await line(recipe.id, "1.000", null, "EL Austernsauce", "Austernsauce");
    const second = await line(recipe.id, "2.000", null, "EL Öl", "Öl");
    const kept = await line(recipe.id, "3.000", null, "Weizenmehl Type 405");
    const recipeBefore = await recipeNow(recipe.id);
    const before = await Promise.all([first, second, kept].map((row) => lineNow(row.id)));

    await upgradeRecipeLines();

    expect(await recipeNow(recipe.id)).toEqual({
      ...recipeBefore,
      version: recipeBefore.version + 1,
    });
    expect(await lineNow(first.id)).toEqual({
      ...before[0],
      name: "Austernsauce",
      unit: "tablespoon",
    });
    expect(await lineNow(second.id)).toEqual({ ...before[1], name: "Öl", unit: "tablespoon" });
    expect(await lineNow(kept.id)).toEqual(before[2]);
  });

  it("resolves a rewritten line's foods again, and its nutrition share follows when the food stays", async () => {
    const recipe = await createTestRecipe(userId);
    const oyster = await aliasOf("Austernsauce");
    const sauce = await line(recipe.id, "1.000", null, "EL Austernsauce", "Austernsauce");
    const milk = await line(recipe.id, "1.000", null, "ltr Milch");
    const other = JSON.stringify(["en:other", 1, null]);

    await getTestDb()
      .insert(schema.recipeNutritionEstimates)
      .values({
        recipeId: recipe.id,
        lines: [
          share(
            lineKey({
              name: "EL Austernsauce",
              amount: 1,
              unit: null,
              ingredientId: oyster.ingredientId,
            })
          ),
          share(lineKey({ name: "ltr Milch", amount: 1, unit: null, ingredientId: null })),
          share(other),
        ],
      });
    expect(await caloriesOf(recipe.id)).toBe(20);

    await upgradeRecipeLines();

    const [estimate] = await getTestDb()
      .select()
      .from(schema.recipeNutritionEstimates)
      .where(eq(schema.recipeNutritionEstimates.recipeId, recipe.id));

    expect((await testLineFoodNames(sauce.id)).map((row) => row.spelling)).toEqual([
      "Austernsauce",
    ]);
    expect((await testLineFoodNames(milk.id)).map((row) => row.spelling)).toEqual(["Milch"]);
    expect(estimate!.lines.map((one) => one.key)).toEqual([
      lineKey({
        name: "Austernsauce",
        amount: 1,
        unit: "tablespoon",
        ingredientId: oyster.ingredientId,
      }),
      other,
    ]);
    expect(await caloriesOf(recipe.id)).toBe(10);
  });

  it("maps grocery and recurring-grocery units to today's ids, without a version bump", async () => {
    const el = await addGrocery("el", "Öl");
    const capital = await addGrocery("EL", "Öl");
    const trays = await addGrocery("Trays", "eggs");
    const today = await addGrocery("tablespoon", "Öl");
    const none = await addGrocery(null, "Salz");
    const recurring = await addRecurring("tl", "Salz");

    const outcome = await upgradeRecipeLines();

    const groceryNow = async (id: string) =>
      (await getTestDb().select().from(schema.groceries).where(eq(schema.groceries.id, id)))[0];

    expect(await groceryNow(el.id)).toEqual({ ...el, unit: "tablespoon" });
    expect(await groceryNow(capital.id)).toEqual({ ...capital, unit: "tablespoon" });
    expect(await groceryNow(trays.id)).toEqual(trays);
    expect(await groceryNow(today.id)).toEqual(today);
    expect(await groceryNow(none.id)).toEqual(none);
    expect(
      (
        await getTestDb()
          .select()
          .from(schema.recurringGroceries)
          .where(eq(schema.recurringGroceries.id, recurring.id))
      )[0]
    ).toEqual({ ...recurring, unit: "teaspoon" });
    expect(outcome).toMatchObject({
      groceriesRead: 4,
      groceriesRewritten: 2,
      recurringRead: 1,
      recurringRewritten: 1,
    });
  });

  it("writes nothing the second time", async () => {
    const recipe = await createTestRecipe(userId);

    await line(recipe.id, "1.000", null, "EL Austernsauce", "Austernsauce");
    await line(recipe.id, null, null, "n. B. Salz");
    await line(recipe.id, "2.000", "large", "eggs");
    await addGrocery("el", "Öl");

    const first = await upgradeRecipeLines();
    const after = await snapshot();
    const second = await upgradeRecipeLines();

    expect(first.recipeLinesRewritten).toBe(3);
    expect(second).toMatchObject({
      recipeLinesRewritten: 0,
      groceriesRewritten: 0,
      recurringRewritten: 0,
    });
    expect(await snapshot()).toEqual(after);
  });

  it("reports each change and the foods it reads in a dry run, and writes nothing", async () => {
    const recipe = await createTestRecipe(userId);
    const sauce = await line(recipe.id, "1.000", null, "EL Austernsauce", "Austernsauce");

    await line(recipe.id, "1.000", null, "ltr Kokosmilch");
    await line(recipe.id, "1.000", null, "Weizenmehl Type 405");
    await addGrocery("el", "Öl");
    await getTestDb()
      .insert(schema.recipeNutritionEstimates)
      .values({
        recipeId: recipe.id,
        lines: [{ key: "[]", calories: 1, fat: 1, carbs: 1, protein: 1 }],
      });
    const before = await snapshot();
    const reported: Array<{ lineId: string; after: unknown; foods?: readonly unknown[] }> = [];

    const outcome = await upgradeRecipeLines({ dryRun: true, onLine: (one) => reported.push(one) });

    expect(await snapshot()).toEqual(before);
    expect(outcome).toMatchObject({ recipeLinesRewritten: 2, groceriesRewritten: 1 });
    expect(reported).toHaveLength(2);
    expect(reported.find((one) => one.lineId === sauce.id)).toEqual({
      recipeId: recipe.id,
      lineId: sauce.id,
      before: { amount: 1, amountMax: null, unit: null, name: "EL Austernsauce" },
      after: { amount: 1, amountMax: null, unit: "tablespoon", name: "Austernsauce" },
      foods: [
        expect.objectContaining({ ingredientId: (await aliasOf("Austernsauce")).ingredientId }),
      ],
    });
    // A text the catalogue lacks reads no food, and none is minted.
    expect(reported.find((one) => one.lineId !== sauce.id)?.foods).toEqual([]);
  });

  it(
    "finishes a pass that stopped between batches, and records its version only once done",
    async () => {
      const recipes = [];
      const oilAlias = await aliasOf("Öl");

      for (let index = 0; index < 6; index++) {
        const recipe = await createTestRecipe(userId);

        recipes.push(recipe);
        const inserted = await getTestDb()
          .insert(schema.recipeIngredients)
          .values(
            Array.from({ length: 100 }, (_, order) => ({
              recipeId: recipe.id,
              amount: "1",
              name: "EL Öl",
              order: String(order),
            }))
          )
          .returning({ id: schema.recipeIngredients.id });

        await getTestDb()
          .insert(schema.recipeIngredientFoods)
          .values(
            inserted.map((row) => ({
              recipeIngredientId: row.id,
              ingredientAliasId: oilAlias.id,
              position: 0,
            }))
          );
      }
      const versions = await Promise.all(
        recipes.map(async (one) => (await recipeNow(one.id)).version)
      );
      const oil = oilAlias.ingredientId;

      for (const recipe of recipes) {
        await estimate(recipe.id, [
          share(lineKey({ name: "EL Öl", amount: 1, unit: null, ingredientId: oil }), 7),
        ]);
      }
      await instanceAt(2);
      writes.failFrom = 2;
      await upgradeLinesFromOlderReleases();

      expect((await readIngredientSeedState()).upgradesVersion).toBe(2);
      const halfway = await getTestDb()
        .select({ unit: schema.recipeIngredients.unit })
        .from(schema.recipeIngredients);

      expect(halfway.filter((row) => row.unit === "tablespoon")).toHaveLength(400);

      writes.failFrom = 0;
      await upgradeLinesFromOlderReleases();

      expect((await readIngredientSeedState()).upgradesVersion).toBe(4);
      for (const [index, recipe] of recipes.entries()) {
        const lines = await listRecipeLinesOf(recipe.id);

        expect(lines.every((one) => one.unit === "tablespoon" && one.name === "Öl")).toBe(true);
        expect((await recipeNow(recipe.id)).version).toBe(versions[index]! + 1);
        // The share ends on the line's new key once, whichever run wrote the line.
        expect(await sharesOf(recipe.id)).toEqual([
          share(lineKey({ name: "Öl", amount: 1, unit: "tablespoon", ingredientId: oil }), 7),
        ]);
      }
    },
    BATCH_TEST_TIMEOUT
  );

  it(
    "writes a recipe with more lines than a batch whole, its version up once",
    async () => {
      const recipe = await createTestRecipe(userId);

      await getTestDb()
        .insert(schema.recipeIngredients)
        .values(
          Array.from({ length: 501 }, (_, order) => ({
            recipeId: recipe.id,
            amount: "1",
            name: "TL Salz",
            order: String(order),
          }))
        );
      const version = (await recipeNow(recipe.id)).version;

      const outcome = await upgradeRecipeLines();

      expect(outcome).toMatchObject({ recipeLinesRead: 501, recipeLinesRewritten: 501 });
      expect((await recipeNow(recipe.id)).version).toBe(version + 1);
    },
    BATCH_TEST_TIMEOUT
  );

  it("never writes over a line changed since it was read", async () => {
    const recipe = await createTestRecipe(userId);
    const row = await line(recipe.id, "1.000", null, "EL Austernsauce");
    const [read] = (await listRecipeLinesOf(recipe.id)).filter((one) => one.id === row.id);
    const version = (await recipeNow(recipe.id)).version;

    await getTestDb()
      .update(schema.recipeIngredients)
      .set({ name: "EL Sojasauce" })
      .where(eq(schema.recipeIngredients.id, row.id));

    const written = await writeUpgradedRecipeLines(
      [
        {
          before: read!,
          name: "Austernsauce",
          unit: "tablespoon",
          amountMax: null,
          shares: { from: [], to: [], singleFood: false },
        },
      ],
      new Map()
    );

    expect(written).toEqual([]);
    expect((await lineNow(row.id)).name).toBe("EL Sojasauce");
    expect((await recipeNow(recipe.id)).version).toBe(version);
  });

  it("waits while the seed corrections or the junk pile are not in, and the next boot runs it", async () => {
    const recipe = await createTestRecipe(userId);
    const row = await line(recipe.id, "1.000", null, "EL Austernsauce");

    await instanceAt(2, { seedCurrent: false });
    await upgradeLinesFromOlderReleases();

    expect((await lineNow(row.id)).name).toBe("EL Austernsauce");
    expect((await readIngredientSeedState()).upgradesVersion).toBe(2);

    await instanceAt(2);
    await upgradeLinesFromOlderReleases();

    expect((await lineNow(row.id)).name).toBe("Austernsauce");
    expect((await readIngredientSeedState()).upgradesVersion).toBe(4);
  });

  it("never runs on an instance above version 4, nor lowers its version", async () => {
    const recipe = await createTestRecipe(userId);
    const row = await line(recipe.id, "1.000", null, "EL Austernsauce");

    await instanceAt(5);
    await upgradeLinesFromOlderReleases();

    expect((await lineNow(row.id)).name).toBe("EL Austernsauce");
    expect((await readIngredientSeedState()).upgradesVersion).toBe(5);
  });

  /** Recipes of one line each as today's parse stores `texts`, which `fromOlderRelease` may misread. */
  async function linesTodayStores(texts: readonly string[], food: string) {
    return await Promise.all(
      texts.map(async (text) => {
        const parsed = parseIngredientLine(text, defaultUnits as UnitsMap)!;
        const recipe = await createTestRecipe(userId);
        const amount = parsed.amount == null ? null : parsed.amount.toFixed(3);

        return await line(recipe.id, amount, parsed.unit, parsed.name, food);
      })
    );
  }

  it("from an earlier 0.28 RC (version 3), moves only stored sizes and touches no other line", async () => {
    // "1-2-3 cups milk" and "EL 2 Öl" are what `fromOlderRelease` would read as an older release's.
    await linesTodayStores(["1-2-3 cups milk", "2-1 cups milk"], "Milch");
    await linesTodayStores(["EL 2 Öl", "2 x EL Öl", "1 or 2 or 3 EL Öl", "2 EL Öl"], "Öl");
    await linesTodayStores(["# Sauce", "2 EL"], "Salz");
    const sized = await createTestRecipe(userId);
    const large = await line(sized.id, "2.000", "large", "eggs");
    const beside = await line(sized.id, "2.000", null, "EL Öl", "Öl");

    await addGrocery("el", "Öl");
    await addRecurring("tl", "Salz");
    await instanceAt(3);
    const before = await snapshot();

    await upgradeLinesFromOlderReleases();

    const after = await snapshot();
    const others = (rows: typeof before.lines) => rows.filter((row) => row.id !== large.id);

    expect((await readIngredientSeedState()).upgradesVersion).toBe(4);
    expect(others(after.lines)).toEqual(others(before.lines));
    expect(await lineNow(large.id)).toEqual({
      ...before.lines.find((row) => row.id === large.id),
      unit: null,
      name: "large eggs",
      version: expect.any(Number),
    });
    expect((await lineNow(beside.id)).name).toBe("EL Öl");
    expect(after.recipes).toEqual(
      before.recipes.map((row) =>
        row.id === sized.id ? { ...row, version: row.version + 1 } : row
      )
    );
    expect(after.lineFoods.filter((row) => row.recipeIngredientId !== large.id)).toEqual(
      before.lineFoods.filter((row) => row.recipeIngredientId !== large.id)
    );
    // Groceries keep what the earlier pass left: the size move is a recipe line's only.
    expect(after.groceries).toEqual(before.groceries);
    expect(after.recurring).toEqual(before.recurring);
    expect(after.estimates).toEqual(before.estimates);
  });

  it("from an earlier 0.28 RC, reads only the lines of recipes with a stored size", async () => {
    await linesTodayStores(["EL 2 Öl", "1-2-3 cups milk"], "Öl");
    const sized = await createTestRecipe(userId);

    await line(sized.id, "2.000", "Large", "eggs");
    await line(sized.id, "1.000", "lg.", "onion");
    await line(sized.id, "2.000", null, "EL Öl", "Öl");
    await addGrocery("el", "Öl");

    expect(await upgradeRecipeLines({ sizesOnly: true })).toMatchObject({
      recipeLinesRead: 3,
      recipeLinesRewritten: 2,
      groceriesRead: 0,
      recurringRead: 0,
    });
  });

  it("holds the catalogue cleanup, which reads lines by their text, until the lines are upgraded", async () => {
    await instanceAt(2, { seedCurrent: false });
    const before = (await readIngredientSeedState()).cleanupVersion;

    await cleanUpCatalogueOnBoot();

    expect((await readIngredientSeedState()).cleanupVersion).toBe(before);
  });

  it("re-reads no foods for a line edited since it was read", async () => {
    const recipe = await createTestRecipe(userId);
    const row = await line(recipe.id, "1.000", null, "EL Austernsauce");

    writes.beforeWrite = async () => {
      await getTestDb()
        .update(schema.recipeIngredients)
        .set({ name: "EL Sojasauce" })
        .where(eq(schema.recipeIngredients.id, row.id));
    };
    const outcome = await upgradeRecipeLines();

    expect(outcome.recipeLinesRewritten).toBe(0);
    expect((await lineNow(row.id)).name).toBe("EL Sojasauce");
    expect(await testLineFoodNames(row.id)).toEqual([]);
  });

  it("changes exactly the line's text, its foods' columns and the recipe's version", async () => {
    const recipe = await createTestRecipe(userId);
    const row = await line(recipe.id, "1.000", null, "EL Austernsauce");
    const recipeBefore = await recipeNow(recipe.id);
    const lineBefore = await lineNow(row.id);

    await upgradeRecipeLines();

    expect(await recipeNow(recipe.id)).toEqual({
      ...recipeBefore,
      version: recipeBefore.version + 1,
    });
    // The resolver's re-point raises the line's own version and writes its join.
    expect(await lineNow(row.id)).toEqual({
      ...lineBefore,
      name: "Austernsauce",
      unit: "tablespoon",
      version: lineBefore.version + 1,
      joined: null,
    });
    expect((await testLineFoodNames(row.id)).map((one) => one.spelling)).toEqual(["Austernsauce"]);
  });

  it("copies a share two rewritten lines shared to both, and drops the old key", async () => {
    const recipe = await createTestRecipe(userId);
    const sugar = await foodOf("Zucker");

    await line(recipe.id, "1.000", null, "EL Zucker", "Zucker");
    await line(recipe.id, "1.000", null, "TL Zucker", "Zucker");
    await estimate(recipe.id, [
      share(lineKey({ name: "", amount: 1, unit: null, ingredientId: sugar })),
    ]);
    expect(await caloriesOf(recipe.id)).toBe(20);

    await upgradeRecipeLines();

    const shares = await sharesOf(recipe.id);

    // In the lines' order, which is their ids'.
    expect(shares).toHaveLength(2);
    expect(shares).toEqual(
      expect.arrayContaining([
        share(lineKey({ name: "", amount: 1, unit: "tablespoon", ingredientId: sugar })),
        share(lineKey({ name: "", amount: 1, unit: "teaspoon", ingredientId: sugar })),
      ])
    );
    expect(await caloriesOf(recipe.id)).toBe(20);
  });

  it("keeps the share of an untouched line beside a rewritten one with the same old key", async () => {
    const recipe = await createTestRecipe(userId);
    const oil = await foodOf("Öl");

    await line(recipe.id, "1.000", null, "Öl", "Öl");
    await line(recipe.id, "1.000", null, "EL Öl", "Öl");
    await estimate(recipe.id, [
      share(lineKey({ name: "", amount: 1, unit: null, ingredientId: oil })),
    ]);
    const before = await caloriesOf(recipe.id);

    await upgradeRecipeLines();

    expect(before).toBe(20);
    expect(await caloriesOf(recipe.id)).toBe(20);
    expect(await sharesOf(recipe.id)).toEqual([
      share(lineKey({ name: "", amount: 1, unit: null, ingredientId: oil })),
      share(lineKey({ name: "", amount: 1, unit: "tablespoon", ingredientId: oil })),
    ]);
  });

  it("copies a share for one food whose unit changed, and the total stays", async () => {
    const recipe = await createTestRecipe(userId);
    const oil = await foodOf("Öl");

    await line(recipe.id, "1.000", null, "EL Öl", "Öl");
    await estimate(recipe.id, [
      share(lineKey({ name: "", amount: 1, unit: null, ingredientId: oil })),
    ]);
    const before = await caloriesOf(recipe.id);

    await upgradeRecipeLines();

    expect(before).toBe(10);
    expect(await caloriesOf(recipe.id)).toBe(before);
    expect(await sharesOf(recipe.id)).toEqual([
      share(lineKey({ name: "", amount: 1, unit: "tablespoon", ingredientId: oil })),
    ]);
  });

  it("leaves a multi-food line whose foods shift ([A, B] -> [B, C]) with no share, total never rising", async () => {
    const recipe = await createTestRecipe(userId);
    const row = await insertTestRecipeLine(
      {
        recipeId: recipe.id,
        amount: "1.000",
        unit: null,
        name: "EL Zucker und Öl",
        order: "0",
        joined: "together",
      },
      [(await aliasOf("Milch")).id, (await aliasOf("Zucker")).id]
    );
    const [milkKey, sugarKey] = (await nutritionLinesNow(recipe.id)).map(lineKey);

    await estimate(recipe.id, [share(milkKey!, 10), share(sugarKey!, 20)]);
    expect(await caloriesOf(recipe.id)).toBe(30);

    await upgradeRecipeLines();

    expect((await testLineFoodNames(row.id)).map((one) => one.spelling)).toEqual(["Zucker", "Öl"]);
    expect(await sharesOf(recipe.id)).toEqual([]);
    expect(await caloriesOf(recipe.id)).toBe(0);
  });

  it("never copies a combined share onto two rewritten lines, so the total never doubles", async () => {
    const recipe = await createTestRecipe(userId);
    const sugar = await foodOf("Zucker");

    await line(recipe.id, "1.000", null, "EL Zucker", "Zucker");
    await line(recipe.id, "1.000", null, "TL Zucker", "Zucker");
    await estimate(recipe.id, [
      {
        ...share(lineKey({ name: "", amount: 1, unit: null, ingredientId: sugar }), 10),
        combined: true,
      },
    ]);
    expect(await caloriesOf(recipe.id)).toBe(10);

    await upgradeRecipeLines();

    expect(await sharesOf(recipe.id)).toEqual([]);
    expect(await caloriesOf(recipe.id)).toBe(0);
  });

  it("drops the share of a single-food line whose food changes on re-read, unless another line holds it", async () => {
    const alone = await createTestRecipe(userId);
    const shared = await createTestRecipe(userId);
    const milk = await foodOf("Milch");
    const aloneRow = await line(alone.id, "1.000", null, "EL Zucker", "Milch");

    await estimate(alone.id, [
      share(lineKey({ name: "", amount: 1, unit: null, ingredientId: milk }), 10),
    ]);
    expect(await caloriesOf(alone.id)).toBe(10);

    const sharedRow = await line(shared.id, "1.000", null, "EL Zucker", "Milch");

    await line(shared.id, "1.000", "tablespoon", "Milch", "Milch");
    await estimate(shared.id, [
      share(lineKey({ name: "", amount: 1, unit: null, ingredientId: milk }), 10),
      share(lineKey({ name: "", amount: 1, unit: "tablespoon", ingredientId: milk }), 25),
    ]);
    expect(await caloriesOf(shared.id)).toBe(35);

    await upgradeRecipeLines();

    expect((await testLineFoodNames(aloneRow.id)).map((one) => one.spelling)).toEqual(["Zucker"]);
    expect(await sharesOf(alone.id)).toEqual([]);
    expect(await caloriesOf(alone.id)).toBe(0);

    expect((await testLineFoodNames(sharedRow.id)).map((one) => one.spelling)).toEqual(["Zucker"]);
    expect(await sharesOf(shared.id)).toEqual([
      share(lineKey({ name: "", amount: 1, unit: "tablespoon", ingredientId: milk }), 25),
    ]);
    expect(await caloriesOf(shared.id)).toBe(25);
  });

  it("copies no share to a line that reads two foods where it read one", async () => {
    const recipe = await createTestRecipe(userId);
    const milk = await foodOf("Milch");
    const row = await line(recipe.id, "1.000", null, "EL Milch und Zucker", "Milch");

    await estimate(recipe.id, [
      share(lineKey({ name: "", amount: 1, unit: null, ingredientId: milk })),
    ]);
    expect(await caloriesOf(recipe.id)).toBe(10);

    await upgradeRecipeLines();

    expect((await testLineFoodNames(row.id)).map((one) => one.spelling)).toEqual([
      "Milch",
      "Zucker",
    ]);
    // Never 10 kcal counted twice: the share stays on the key the line still has.
    expect(await sharesOf(recipe.id)).toEqual([
      share(lineKey({ name: "", amount: 1, unit: "tablespoon", ingredientId: milk })),
    ]);
    expect(await caloriesOf(recipe.id)).toBe(10);
  });

  it("moves neither share of two foods onto a third the line reads now", async () => {
    const recipe = await createTestRecipe(userId);

    await insertTestRecipeLine(
      {
        recipeId: recipe.id,
        amount: "1.000",
        unit: null,
        name: "EL Milch",
        order: "0",
        joined: "together",
      },
      [(await aliasOf("Zucker")).id, (await aliasOf("Öl")).id]
    );
    const [sugarKey, oilKey] = (await nutritionLinesNow(recipe.id)).map(lineKey);

    await estimate(recipe.id, [share(sugarKey!, 10), share(oilKey!, 20)]);
    expect(await caloriesOf(recipe.id)).toBe(30);

    await upgradeRecipeLines();

    expect(await sharesOf(recipe.id)).toEqual([]);
    expect(await caloriesOf(recipe.id)).toBe(0);
  });

  it("copies no share to a line that reads one food where it read two, total never rising", async () => {
    const recipe = await createTestRecipe(userId);
    const row = await insertTestRecipeLine(
      {
        recipeId: recipe.id,
        amount: "1.000",
        unit: null,
        name: "EL Zucker",
        order: "0",
        joined: "together",
      },
      [(await aliasOf("Milch")).id, (await aliasOf("Zucker")).id]
    );
    const [milkKey, sugarKey] = (await nutritionLinesNow(recipe.id)).map(lineKey);

    await estimate(recipe.id, [share(milkKey!, 10), share(sugarKey!, 20)]);
    expect(await caloriesOf(recipe.id)).toBe(30);

    await upgradeRecipeLines();

    expect((await testLineFoodNames(row.id)).map((one) => one.spelling)).toEqual(["Zucker"]);
    expect(await sharesOf(recipe.id)).toEqual([]);
    expect(await caloriesOf(recipe.id)).toBe(0);
  });

  it("creates no share where none was stored, and lets an existing share under the new key win", async () => {
    const bare = await createTestRecipe(userId);
    const kept = await createTestRecipe(userId);
    const oil = await foodOf("Öl");
    const other = JSON.stringify(["en:other", 1, null]);

    await line(bare.id, "1.000", null, "EL Öl", "Öl");
    await estimate(bare.id, [share(other)]);
    expect(await caloriesOf(bare.id)).toBe(0);
    await line(kept.id, "1.000", null, "EL Öl", "Öl");
    await estimate(kept.id, [
      share(lineKey({ name: "", amount: 1, unit: null, ingredientId: oil }), 10),
      share(lineKey({ name: "", amount: 1, unit: "tablespoon", ingredientId: oil }), 99),
    ]);
    expect(await caloriesOf(kept.id)).toBe(10);

    await upgradeRecipeLines();

    expect(await sharesOf(bare.id)).toEqual([share(other)]);
    expect(await caloriesOf(bare.id)).toBe(0);
    expect(await sharesOf(kept.id)).toEqual([
      share(lineKey({ name: "", amount: 1, unit: "tablespoon", ingredientId: oil }), 99),
    ]);
    expect(await caloriesOf(kept.id)).toBe(99);
  });

  it("skips a recipe that fails alone, upgrades the rest, and records its version only once none fail", async () => {
    const failing = await createTestRecipe(userId);
    const fine = await createTestRecipe(userId);
    const stuck = await line(failing.id, "1.000", null, "EL Öl");
    const done = await line(fine.id, "1.000", null, "EL Öl");

    await instanceAt(2);
    writes.failRecipe = failing.id;
    expect(await upgradeRecipeLines()).toMatchObject({
      recipeLinesRewritten: 1,
      recipesSkipped: 1,
    });
    await upgradeLinesFromOlderReleases();

    expect((await lineNow(stuck.id)).name).toBe("EL Öl");
    expect((await lineNow(done.id)).name).toBe("Öl");
    expect((await readIngredientSeedState()).upgradesVersion).toBe(2);

    writes.failRecipe = null;
    await upgradeLinesFromOlderReleases();

    expect((await lineNow(stuck.id)).name).toBe("Öl");
    expect((await readIngredientSeedState()).upgradesVersion).toBe(4);
  });

  it("logs a failed write by its recipe, class and code, never the line's text", async () => {
    const recipe = await createTestRecipe(userId);

    await line(recipe.id, "1.000", null, "EL Austernsauce");
    await instanceAt(2);
    class FailedQuery extends Error {}
    writes.failRecipe = recipe.id;
    writes.failWith = new FailedQuery(
      "Failed query: update recipe_ingredients\nparams: Austernsauce,tablespoon,EL Austernsauce",
      { cause: Object.assign(new Error("Key (name)=(EL Austernsauce) exists"), { code: "23505" }) }
    );

    await upgradeLinesFromOlderReleases();

    const text = loggedText();

    expect(text).toContain(recipe.id);
    expect(text).toContain("FailedQuery");
    expect(text).toContain("23505");
    expect(text).not.toContain("Austernsauce");
    expect(text).not.toContain("Failed query");
  });

  it("counts a recipe whose foods fail after its text is written, and records the version", async () => {
    const failing = await createTestRecipe(userId);
    const fine = await createTestRecipe(userId);
    const stuck = await line(failing.id, "1.000", null, "EL Austernsauce");
    const done = await line(fine.id, "1.000", null, "EL Öl");

    await instanceAt(2);
    writes.failResolve = new Set([stuck.id]);

    await upgradeLinesFromOlderReleases();

    expect(await lineNow(stuck.id)).toMatchObject({ name: "Austernsauce", unit: "tablespoon" });
    expect(await testLineFoodNames(stuck.id)).toEqual([]);
    expect((await testLineFoodNames(done.id)).map((one) => one.spelling)).toEqual(["Öl"]);
    expect(writes.calls).toBe(1);
    expect((await readIngredientSeedState()).upgradesVersion).toBe(4);
    const summary = logged.find(
      (call) =>
        call[2] ===
        "Upgraded ingredient lines from older releases; 1 recipe: their lines' text is fixed; their foods or nutrition estimate may be the ones stored before"
    );

    expect(summary?.[1]).toMatchObject({
      recipeLinesRewritten: 2,
      recipesSkipped: 0,
      recipesFoodsOrEstimateFailed: 1,
    });
  });

  it("counts a recipe once with honest summary wording when the share step fails after resolveAgain", async () => {
    const failing = await createTestRecipe(userId);
    const fine = await createTestRecipe(userId);
    const milk = await foodOf("Milch");
    const stuck = await line(failing.id, "1.000", null, "EL Zucker", "Milch");
    const done = await line(fine.id, "1.000", null, "EL Öl", "Öl");

    await estimate(failing.id, [
      share(lineKey({ name: "", amount: 1, unit: null, ingredientId: milk }), 10),
    ]);
    await instanceAt(2);
    writes.failShares = new Set([failing.id]);

    await upgradeLinesFromOlderReleases();

    expect(await lineNow(stuck.id)).toMatchObject({ name: "Zucker", unit: "tablespoon" });
    // resolveAgain committed its new food before the share step failed.
    expect((await testLineFoodNames(stuck.id)).map((one) => one.spelling)).toEqual(["Zucker"]);
    expect((await testLineFoodNames(done.id)).map((one) => one.spelling)).toEqual(["Öl"]);
    expect((await readIngredientSeedState()).upgradesVersion).toBe(4);
    const summary = logged.find(
      (call) =>
        call[2] ===
        "Upgraded ingredient lines from older releases; 1 recipe: their lines' text is fixed; their foods or nutrition estimate may be the ones stored before"
    );

    expect(summary?.[1]).toMatchObject({
      recipeLinesRewritten: 2,
      recipesSkipped: 0,
      recipesFoodsOrEstimateFailed: 1,
    });
  });

  it("reads each recipe's foods alone when a batch's re-read fails, never writing again", async () => {
    const first = await createTestRecipe(userId);
    const second = await createTestRecipe(userId);
    const sauce = await line(first.id, "1.000", null, "EL Austernsauce");
    const oil = await line(second.id, "1.000", null, "EL Öl");

    writes.failResolve = "first";

    expect(await upgradeRecipeLines()).toMatchObject({
      recipeLinesRewritten: 2,
      recipesSkipped: 0,
      recipesFoodsOrEstimateFailed: 0,
    });
    expect(writes.calls).toBe(1);
    expect((await testLineFoodNames(sauce.id)).map((one) => one.spelling)).toEqual([
      "Austernsauce",
    ]);
    expect((await testLineFoodNames(oil.id)).map((one) => one.spelling)).toEqual(["Öl"]);
  });
});
