// @vitest-environment node
/**
 * Every move of a food or household folds Pantry entries instead of dropping rows (ADR-0036):
 * merging foods, moving a spelling, splitting a food, merging households, and the pre-0.25 upgrade.
 */
import { and, eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { getHouseholdIdForUser, joinHousehold } from "@norish/db/repositories/households";
import {
  lockFoods,
  mergeCatalogueIngredients,
  moveCatalogueAlias,
  splitCatalogueIngredient,
} from "@norish/db/repositories/ingredient-relocation";
import { setPantryIngredientFood } from "@norish/db/repositories/upgrades";
import { ingredients, pantryIngredients } from "@norish/db/schema";

import {
  addTestSpelling,
  createTestUser,
  getTestDb,
  mintTestFood,
  testHouseholdOf,
} from "../../../helpers/db-test-helpers";
import { RepositoryTestBase } from "../../../helpers/repository-test-base";

interface EntrySnapshot {
  amount: number | null;
  unit: string | null;
  expiryDate: string | null;
  runOut: boolean;
}

describe("pantry folding across moves", () => {
  const testBase = new RepositoryTestBase("test_pantry_moves");

  let userId: string;
  let householdId: string;

  beforeAll(async () => {
    await testBase.setup();
  });

  beforeEach(async () => {
    const [user] = await testBase.beforeEachTest();

    userId = user.id;
    householdId = testHouseholdOf(userId);
  });

  afterAll(async () => {
    await testBase.teardown();
  });

  async function seedEntry(values: {
    householdId?: string;
    userId?: string | null;
    ingredientId: string;
    ingredientAliasId?: string | null;
    amount?: number | null;
    unit?: string | null;
    expiryDate?: string | null;
    runOut?: boolean;
  }): Promise<string> {
    const [row] = await getTestDb()
      .insert(pantryIngredients)
      .values({
        householdId: values.householdId ?? householdId,
        userId: values.userId === undefined ? userId : values.userId,
        ingredientId: values.ingredientId,
        ingredientAliasId: values.ingredientAliasId ?? null,
        amount: values.amount == null ? null : String(values.amount),
        unit: values.unit ?? null,
        expiryDate: values.expiryDate ?? null,
        runOut: values.runOut ?? false,
      })
      .returning({ id: pantryIngredients.id });

    return row!.id;
  }

  async function entriesFor(hId: string, ingredientId: string): Promise<EntrySnapshot[]> {
    const rows = await getTestDb()
      .select({
        amount: pantryIngredients.amount,
        unit: pantryIngredients.unit,
        expiryDate: pantryIngredients.expiryDate,
        runOut: pantryIngredients.runOut,
      })
      .from(pantryIngredients)
      .where(
        and(
          eq(pantryIngredients.householdId, hId),
          eq(pantryIngredients.ingredientId, ingredientId)
        )
      );

    return rows
      .map((row) => ({
        amount: row.amount === null ? null : Number(row.amount),
        unit: row.unit,
        expiryDate: row.expiryDate,
        runOut: row.runOut,
      }))
      .sort((a, b) =>
        `${a.runOut}|${a.expiryDate ?? ""}|${a.unit ?? ""}`.localeCompare(
          `${b.runOut}|${b.expiryDate ?? ""}|${b.unit ?? ""}`
        )
      );
  }

  describe("merging foods", () => {
    it("sums matching dated slots and preserves distinct dates on both sides", async () => {
      const target = await mintTestFood(householdId, "bread");
      const source = await mintTestFood(householdId, "brood");

      await seedEntry({
        ingredientId: target.ingredientId,
        ingredientAliasId: target.aliasId,
        amount: 2,
        unit: "loaf",
        expiryDate: "2026-12-18",
      });
      await seedEntry({
        ingredientId: target.ingredientId,
        ingredientAliasId: target.aliasId,
        amount: 1,
        unit: "loaf",
        expiryDate: "2026-12-20",
      });
      await seedEntry({
        ingredientId: source.ingredientId,
        ingredientAliasId: source.aliasId,
        amount: 1,
        unit: "loaf",
        expiryDate: "2026-12-18",
      });
      await seedEntry({
        ingredientId: source.ingredientId,
        ingredientAliasId: source.aliasId,
        amount: 3,
        unit: "loaf",
        expiryDate: "2026-12-22",
      });

      await getTestDb().transaction((tx) =>
        mergeCatalogueIngredients(tx, source.ingredientId, target.ingredientId)
      );

      expect(await entriesFor(householdId, target.ingredientId)).toEqual([
        { amount: 3, unit: "loaf", expiryDate: "2026-12-18", runOut: false },
        { amount: 1, unit: "loaf", expiryDate: "2026-12-20", runOut: false },
        { amount: 3, unit: "loaf", expiryDate: "2026-12-22", runOut: false },
      ]);
    });

    it("lets the non-run-out side win in either direction, and keeps one run-out when both are", async () => {
      // Target run-out, source active -> source wins.
      const t1 = await mintTestFood(householdId, "milk");
      const s1 = await mintTestFood(householdId, "melk");

      await seedEntry({
        ingredientId: t1.ingredientId,
        ingredientAliasId: t1.aliasId,
        amount: 2,
        unit: "L",
        runOut: true,
      });
      await seedEntry({
        ingredientId: s1.ingredientId,
        ingredientAliasId: s1.aliasId,
        amount: 1,
        unit: "L",
        expiryDate: "2026-12-20",
      });
      await getTestDb().transaction((tx) =>
        mergeCatalogueIngredients(tx, s1.ingredientId, t1.ingredientId)
      );
      expect(await entriesFor(householdId, t1.ingredientId)).toEqual([
        { amount: 1, unit: "L", expiryDate: "2026-12-20", runOut: false },
      ]);

      // Target active, source run-out -> target wins.
      const t2 = await mintTestFood(householdId, "butter");
      const s2 = await mintTestFood(householdId, "boter");

      await seedEntry({
        ingredientId: t2.ingredientId,
        ingredientAliasId: t2.aliasId,
        amount: 250,
        unit: "g",
        expiryDate: "2026-12-24",
      });
      await seedEntry({
        ingredientId: s2.ingredientId,
        ingredientAliasId: s2.aliasId,
        amount: 500,
        unit: "g",
        runOut: true,
      });
      await getTestDb().transaction((tx) =>
        mergeCatalogueIngredients(tx, s2.ingredientId, t2.ingredientId)
      );
      expect(await entriesFor(householdId, t2.ingredientId)).toEqual([
        { amount: 250, unit: "g", expiryDate: "2026-12-24", runOut: false },
      ]);

      // Both run-out -> target's single run-out stays.
      const t3 = await mintTestFood(householdId, "eggs");
      const s3 = await mintTestFood(householdId, "eieren");
      const keptId = await seedEntry({
        ingredientId: t3.ingredientId,
        ingredientAliasId: t3.aliasId,
        amount: 6,
        runOut: true,
      });

      await seedEntry({
        ingredientId: s3.ingredientId,
        ingredientAliasId: s3.aliasId,
        amount: 12,
        runOut: true,
      });
      await getTestDb().transaction((tx) =>
        mergeCatalogueIngredients(tx, s3.ingredientId, t3.ingredientId)
      );
      expect(await entriesFor(householdId, t3.ingredientId)).toEqual([
        { amount: 6, unit: null, expiryDate: null, runOut: true },
      ]);

      const [remaining] = await getTestDb()
        .select({ id: pantryIngredients.id })
        .from(pantryIngredients)
        .where(eq(pantryIngredients.ingredientId, t3.ingredientId));

      expect(remaining?.id).toBe(keptId);
    });
  });

  describe("moving a spelling", () => {
    it("folds moved spelling entries into the target without losing dates or touching other spellings", async () => {
      const source = await mintTestFood(householdId, "dough");
      const target = await mintTestFood(householdId, "bread");
      const movedAlias = await addTestSpelling(source.ingredientId, "sourdough");

      // Another spelling on source must stay on source.
      await seedEntry({
        ingredientId: source.ingredientId,
        ingredientAliasId: source.aliasId,
        amount: 500,
        unit: "g",
        expiryDate: "2026-12-19",
      });
      // Entries under the moved spelling: one matches target, one has a new date.
      await seedEntry({
        ingredientId: source.ingredientId,
        ingredientAliasId: movedAlias,
        amount: 1,
        unit: "loaf",
        expiryDate: "2026-12-18",
      });
      await seedEntry({
        ingredientId: source.ingredientId,
        ingredientAliasId: movedAlias,
        amount: 1,
        unit: "loaf",
        expiryDate: "2026-12-25",
      });
      await seedEntry({
        ingredientId: target.ingredientId,
        ingredientAliasId: target.aliasId,
        amount: 2,
        unit: "loaf",
        expiryDate: "2026-12-18",
      });

      await getTestDb().transaction(async (tx) => {
        await lockFoods(tx, [source.ingredientId, target.ingredientId]);
        await moveCatalogueAlias(tx, movedAlias, target.ingredientId);
      });

      expect(await entriesFor(householdId, source.ingredientId)).toEqual([
        { amount: 500, unit: "g", expiryDate: "2026-12-19", runOut: false },
      ]);
      expect(await entriesFor(householdId, target.ingredientId)).toEqual([
        { amount: 3, unit: "loaf", expiryDate: "2026-12-18", runOut: false },
        { amount: 1, unit: "loaf", expiryDate: "2026-12-25", runOut: false },
      ]);
    });

    it("lets the non-run-out side win when moving a spelling", async () => {
      const source = await mintTestFood(householdId, "dairy");
      const target1 = await mintTestFood(householdId, "cream");
      const target2 = await mintTestFood(householdId, "yogurt");
      const creamAlias = await addTestSpelling(source.ingredientId, "heavy cream");
      const yogurtAlias = await addTestSpelling(source.ingredientId, "greek yogurt");

      // Target run-out, moved spelling active -> active wins.
      await seedEntry({
        ingredientId: target1.ingredientId,
        ingredientAliasId: target1.aliasId,
        amount: 200,
        unit: "ml",
        runOut: true,
      });
      await seedEntry({
        ingredientId: source.ingredientId,
        ingredientAliasId: creamAlias,
        amount: 250,
        unit: "ml",
        expiryDate: "2026-12-21",
      });

      // Target active, moved spelling run-out -> target active wins.
      await seedEntry({
        ingredientId: target2.ingredientId,
        ingredientAliasId: target2.aliasId,
        amount: 500,
        unit: "g",
        expiryDate: "2026-12-22",
      });
      await seedEntry({
        ingredientId: source.ingredientId,
        ingredientAliasId: yogurtAlias,
        amount: 400,
        unit: "g",
        runOut: true,
      });

      await getTestDb().transaction(async (tx) => {
        await lockFoods(tx, [source.ingredientId, target1.ingredientId, target2.ingredientId]);
        await moveCatalogueAlias(tx, creamAlias, target1.ingredientId);
        await moveCatalogueAlias(tx, yogurtAlias, target2.ingredientId);
      });

      expect(await entriesFor(householdId, target1.ingredientId)).toEqual([
        { amount: 250, unit: "ml", expiryDate: "2026-12-21", runOut: false },
      ]);
      expect(await entriesFor(householdId, target2.ingredientId)).toEqual([
        { amount: 500, unit: "g", expiryDate: "2026-12-22", runOut: false },
      ]);
    });
  });

  describe("splitting a food", () => {
    it("folds copies of dated entries into every split part, beating run-out targets", async () => {
      const combined = await mintTestFood(householdId, "salt and pepper");
      const salt = await mintTestFood(householdId, "salt");
      const pepper = await mintTestFood(householdId, "pepper");

      // Source has two dated entries.
      await seedEntry({
        ingredientId: combined.ingredientId,
        ingredientAliasId: combined.aliasId,
        amount: 100,
        unit: "g",
        expiryDate: "2027-01-01",
      });
      await seedEntry({
        ingredientId: combined.ingredientId,
        ingredientAliasId: combined.aliasId,
        amount: 50,
        unit: "g",
        expiryDate: "2027-06-01",
      });

      // Salt already has a matching dated entry; pepper has run out.
      await seedEntry({
        ingredientId: salt.ingredientId,
        ingredientAliasId: salt.aliasId,
        amount: 200,
        unit: "g",
        expiryDate: "2027-01-01",
      });
      await seedEntry({
        ingredientId: pepper.ingredientId,
        ingredientAliasId: pepper.aliasId,
        amount: 25,
        unit: "g",
        runOut: true,
      });

      await getTestDb().transaction(async (tx) => {
        await lockFoods(tx, [combined.ingredientId, salt.ingredientId, pepper.ingredientId]);
        await splitCatalogueIngredient(
          tx,
          combined.ingredientId,
          [
            { ingredientId: salt.ingredientId, aliasId: salt.aliasId, text: "salt" },
            { ingredientId: pepper.ingredientId, aliasId: pepper.aliasId, text: "pepper" },
          ],
          "together"
        );
      });

      expect(await entriesFor(householdId, salt.ingredientId)).toEqual([
        { amount: 300, unit: "g", expiryDate: "2027-01-01", runOut: false },
        { amount: 50, unit: "g", expiryDate: "2027-06-01", runOut: false },
      ]);
      expect(await entriesFor(householdId, pepper.ingredientId)).toEqual([
        { amount: 100, unit: "g", expiryDate: "2027-01-01", runOut: false },
        { amount: 50, unit: "g", expiryDate: "2027-06-01", runOut: false },
      ]);
    });

    it("keeps active targets and copies run-out only where a part had none when splitting a run-out food", async () => {
      const combined = await mintTestFood(householdId, "oil and vinegar");
      const oil = await mintTestFood(householdId, "oil");
      const vinegar = await mintTestFood(householdId, "vinegar");

      await seedEntry({
        ingredientId: combined.ingredientId,
        ingredientAliasId: combined.aliasId,
        amount: 500,
        unit: "ml",
        runOut: true,
      });
      await seedEntry({
        ingredientId: oil.ingredientId,
        ingredientAliasId: oil.aliasId,
        amount: 1,
        unit: "L",
        expiryDate: "2027-02-01",
      });

      await getTestDb().transaction(async (tx) => {
        await lockFoods(tx, [combined.ingredientId, oil.ingredientId, vinegar.ingredientId]);
        await splitCatalogueIngredient(
          tx,
          combined.ingredientId,
          [
            { ingredientId: oil.ingredientId, aliasId: oil.aliasId, text: "oil" },
            { ingredientId: vinegar.ingredientId, aliasId: vinegar.aliasId, text: "vinegar" },
          ],
          "together"
        );
      });

      expect(await entriesFor(householdId, oil.ingredientId)).toEqual([
        { amount: 1, unit: "L", expiryDate: "2027-02-01", runOut: false },
      ]);
      expect(await entriesFor(householdId, vinegar.ingredientId)).toEqual([
        { amount: 500, unit: "ml", expiryDate: null, runOut: true },
      ]);
    });
  });

  describe("merging households", () => {
    it("folds dated and run-out entries across both households when a single-member household joins", async () => {
      const joiner = await createTestUser();
      const joinerHouseholdId = (await getHouseholdIdForUser(joiner.id))!;

      // Shared seeded-like foods with identical names in both households merge in catalogue then pantry.
      const hostBread = await mintTestFood(householdId, "bread");
      const joinerBread = await mintTestFood(joinerHouseholdId, "bread");
      const hostMilk = await mintTestFood(householdId, "milk");
      const joinerMilk = await mintTestFood(joinerHouseholdId, "milk");
      const hostEggs = await mintTestFood(householdId, "eggs");
      const joinerEggs = await mintTestFood(joinerHouseholdId, "eggs");
      const hostSalt = await mintTestFood(householdId, "salt");
      const joinerSalt = await mintTestFood(joinerHouseholdId, "salt");

      // Bread: overlapping date sums, distinct date preserved.
      await seedEntry({
        householdId,
        userId,
        ingredientId: hostBread.ingredientId,
        ingredientAliasId: hostBread.aliasId,
        amount: 2,
        unit: "loaf",
        expiryDate: "2026-12-18",
      });
      await seedEntry({
        householdId: joinerHouseholdId,
        userId: joiner.id,
        ingredientId: joinerBread.ingredientId,
        ingredientAliasId: joinerBread.aliasId,
        amount: 1,
        unit: "loaf",
        expiryDate: "2026-12-18",
      });
      await seedEntry({
        householdId: joinerHouseholdId,
        userId: joiner.id,
        ingredientId: joinerBread.ingredientId,
        ingredientAliasId: joinerBread.aliasId,
        amount: 1,
        unit: "loaf",
        expiryDate: "2026-12-22",
      });

      // Milk: host run-out, joiner active -> joiner's active wins.
      await seedEntry({
        householdId,
        userId,
        ingredientId: hostMilk.ingredientId,
        ingredientAliasId: hostMilk.aliasId,
        amount: 2,
        unit: "L",
        runOut: true,
      });
      await seedEntry({
        householdId: joinerHouseholdId,
        userId: joiner.id,
        ingredientId: joinerMilk.ingredientId,
        ingredientAliasId: joinerMilk.aliasId,
        amount: 1,
        unit: "L",
        expiryDate: "2026-12-19",
      });

      // Eggs: host active, joiner run-out -> host's active wins.
      await seedEntry({
        householdId,
        userId,
        ingredientId: hostEggs.ingredientId,
        ingredientAliasId: hostEggs.aliasId,
        amount: 6,
        expiryDate: "2026-12-24",
      });
      await seedEntry({
        householdId: joinerHouseholdId,
        userId: joiner.id,
        ingredientId: joinerEggs.ingredientId,
        ingredientAliasId: joinerEggs.aliasId,
        amount: 12,
        runOut: true,
      });

      // Salt: both run-out -> host's single run-out stays.
      await seedEntry({
        householdId,
        userId,
        ingredientId: hostSalt.ingredientId,
        ingredientAliasId: hostSalt.aliasId,
        amount: 500,
        unit: "g",
        runOut: true,
      });
      await seedEntry({
        householdId: joinerHouseholdId,
        userId: joiner.id,
        ingredientId: joinerSalt.ingredientId,
        ingredientAliasId: joinerSalt.aliasId,
        amount: 250,
        unit: "g",
        runOut: true,
      });

      await joinHousehold(joiner.id, { householdId });

      expect(await entriesFor(householdId, hostBread.ingredientId)).toEqual([
        { amount: 3, unit: "loaf", expiryDate: "2026-12-18", runOut: false },
        { amount: 1, unit: "loaf", expiryDate: "2026-12-22", runOut: false },
      ]);
      expect(await entriesFor(householdId, hostMilk.ingredientId)).toEqual([
        { amount: 1, unit: "L", expiryDate: "2026-12-19", runOut: false },
      ]);
      expect(await entriesFor(householdId, hostEggs.ingredientId)).toEqual([
        { amount: 6, unit: null, expiryDate: "2026-12-24", runOut: false },
      ]);
      expect(await entriesFor(householdId, hostSalt.ingredientId)).toEqual([
        { amount: 500, unit: "g", expiryDate: null, runOut: true },
      ]);
    });
  });

  describe("pre-0.25 upgrade (setPantryIngredientFood)", () => {
    async function legacyIngredient(name: string): Promise<string> {
      const [row] = await getTestDb()
        .insert(ingredients)
        .values({ name, householdId })
        .returning({ id: ingredients.id });

      return row!.id;
    }

    it("folds matching slots, keeps distinct dates, and lets active beat run-out on either side", async () => {
      const bread = await mintTestFood(householdId, "bread");
      const oldBread1 = await legacyIngredient("old bread 1");
      const oldBread2 = await legacyIngredient("old bread 2");

      await seedEntry({
        ingredientId: bread.ingredientId,
        ingredientAliasId: bread.aliasId,
        amount: 2,
        unit: "loaf",
        expiryDate: "2026-12-18",
      });
      const sameDateId = await seedEntry({
        ingredientId: oldBread1,
        ingredientAliasId: null,
        amount: 1,
        unit: "loaf",
        expiryDate: "2026-12-18",
      });
      const otherDateId = await seedEntry({
        ingredientId: oldBread2,
        ingredientAliasId: null,
        amount: 1,
        unit: "loaf",
        expiryDate: "2026-12-22",
      });

      await setPantryIngredientFood(sameDateId, bread);
      await setPantryIngredientFood(otherDateId, bread);

      expect(await entriesFor(householdId, bread.ingredientId)).toEqual([
        { amount: 3, unit: "loaf", expiryDate: "2026-12-18", runOut: false },
        { amount: 1, unit: "loaf", expiryDate: "2026-12-22", runOut: false },
      ]);

      // Target run-out, upgrading row active -> upgrading row wins.
      const milk = await mintTestFood(householdId, "milk");
      const oldMilk = await legacyIngredient("old milk");

      await seedEntry({
        ingredientId: milk.ingredientId,
        ingredientAliasId: milk.aliasId,
        amount: 2,
        unit: "L",
        runOut: true,
      });
      const activeOldId = await seedEntry({
        ingredientId: oldMilk,
        ingredientAliasId: null,
        amount: 1,
        unit: "L",
        expiryDate: "2026-12-20",
      });

      await setPantryIngredientFood(activeOldId, milk);
      expect(await entriesFor(householdId, milk.ingredientId)).toEqual([
        { amount: 1, unit: "L", expiryDate: "2026-12-20", runOut: false },
      ]);

      // Target active, upgrading row run-out -> target wins.
      const butter = await mintTestFood(householdId, "butter");
      const oldButter = await legacyIngredient("old butter");

      await seedEntry({
        ingredientId: butter.ingredientId,
        ingredientAliasId: butter.aliasId,
        amount: 250,
        unit: "g",
        expiryDate: "2026-12-25",
      });
      const runOutOldId = await seedEntry({
        ingredientId: oldButter,
        ingredientAliasId: null,
        amount: 500,
        unit: "g",
        runOut: true,
      });

      await setPantryIngredientFood(runOutOldId, butter);
      expect(await entriesFor(householdId, butter.ingredientId)).toEqual([
        { amount: 250, unit: "g", expiryDate: "2026-12-25", runOut: false },
      ]);
    });
  });
});
