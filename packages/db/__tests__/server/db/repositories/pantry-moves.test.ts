// @vitest-environment node
/**
 * Every move of a food or household folds Pantry entries instead of dropping rows (ADR-0036):
 * merging foods, moving a spelling, splitting a food, merging households, and the pre-0.25 upgrade.
 */
import { and, eq, inArray } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { holdLock } from "@norish/db/drizzle";
import { getHouseholdIdForUser, joinHousehold } from "@norish/db/repositories/households";
import {
  lockFoods,
  mergeCatalogueIngredients,
  moveCatalogueAlias,
  splitCatalogueIngredient,
} from "@norish/db/repositories/ingredient-relocation";
import {
  addPantryIngredients,
  removePantryFood,
  savePantryFood,
} from "@norish/db/repositories/pantry";
import { setPantryIngredientFood } from "@norish/db/repositories/upgrades";
import { households, ingredients, pantryIngredients } from "@norish/db/schema";

import {
  addTestSpelling,
  createTestIngredient,
  createTestUser,
  getTestDb,
  mintTestFood,
  testHouseholdOf,
} from "../../../helpers/db-test-helpers";
import { raceBehind } from "../../../helpers/lock-race";
import { RepositoryTestBase } from "../../../helpers/repository-test-base";

type Food = Awaited<ReturnType<typeof mintTestFood>>;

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

      // Both run-out, target unknown amount + source known -> keeps target id and adopts known amount.
      const t4 = await mintTestFood(householdId, "oats");
      const s4 = await mintTestFood(householdId, "haver");
      const unknownTargetId = await seedEntry({
        ingredientId: t4.ingredientId,
        ingredientAliasId: t4.aliasId,
        runOut: true,
      });

      await seedEntry({
        ingredientId: s4.ingredientId,
        ingredientAliasId: s4.aliasId,
        amount: 2,
        unit: "L",
        runOut: true,
      });
      await getTestDb().transaction((tx) =>
        mergeCatalogueIngredients(tx, s4.ingredientId, t4.ingredientId)
      );
      expect(await entriesFor(householdId, t4.ingredientId)).toEqual([
        { amount: 2, unit: "L", expiryDate: null, runOut: true },
      ]);
      const [adopted] = await getTestDb()
        .select({ id: pantryIngredients.id })
        .from(pantryIngredients)
        .where(eq(pantryIngredients.ingredientId, t4.ingredientId));

      expect(adopted?.id).toBe(unknownTargetId);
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

    it("keeps target id and known amount when both sides have run out on a spelling move", async () => {
      const source = await mintTestFood(householdId, "dairy-out");
      const targetUnknown = await mintTestFood(householdId, "milk-out");
      const targetKnown = await mintTestFood(householdId, "cream-out");
      const milkAlias = await addTestSpelling(source.ingredientId, "whole milk");
      const creamAlias = await addTestSpelling(source.ingredientId, "whipping cream");

      const unknownTargetId = await seedEntry({
        ingredientId: targetUnknown.ingredientId,
        ingredientAliasId: targetUnknown.aliasId,
        runOut: true,
      });

      await seedEntry({
        ingredientId: source.ingredientId,
        ingredientAliasId: milkAlias,
        amount: 2,
        unit: "L",
        runOut: true,
      });

      const knownTargetId = await seedEntry({
        ingredientId: targetKnown.ingredientId,
        ingredientAliasId: targetKnown.aliasId,
        amount: 500,
        unit: "ml",
        runOut: true,
      });

      await seedEntry({
        ingredientId: source.ingredientId,
        ingredientAliasId: creamAlias,
        amount: 250,
        unit: "ml",
        runOut: true,
      });

      await getTestDb().transaction(async (tx) => {
        await lockFoods(tx, [
          source.ingredientId,
          targetUnknown.ingredientId,
          targetKnown.ingredientId,
        ]);
        await moveCatalogueAlias(tx, milkAlias, targetUnknown.ingredientId);
        await moveCatalogueAlias(tx, creamAlias, targetKnown.ingredientId);
      });

      expect(await entriesFor(householdId, targetUnknown.ingredientId)).toEqual([
        { amount: 2, unit: "L", expiryDate: null, runOut: true },
      ]);
      expect(await entriesFor(householdId, targetKnown.ingredientId)).toEqual([
        { amount: 500, unit: "ml", expiryDate: null, runOut: true },
      ]);

      const [keptUnknown] = await getTestDb()
        .select({ id: pantryIngredients.id })
        .from(pantryIngredients)
        .where(eq(pantryIngredients.ingredientId, targetUnknown.ingredientId));
      const [keptKnown] = await getTestDb()
        .select({ id: pantryIngredients.id })
        .from(pantryIngredients)
        .where(eq(pantryIngredients.ingredientId, targetKnown.ingredientId));

      expect(keptUnknown?.id).toBe(unknownTargetId);
      expect(keptKnown?.id).toBe(knownTargetId);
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

    it("keeps target id and known amount when splitting a run-out food into run-out parts", async () => {
      const combined = await mintTestFood(householdId, "herbs and spices");
      const herbs = await mintTestFood(householdId, "herbs");
      const spices = await mintTestFood(householdId, "spices");

      await seedEntry({
        ingredientId: combined.ingredientId,
        ingredientAliasId: combined.aliasId,
        amount: 2,
        unit: "L",
        runOut: true,
      });
      const herbsId = await seedEntry({
        ingredientId: herbs.ingredientId,
        ingredientAliasId: herbs.aliasId,
        runOut: true,
      });
      const spicesId = await seedEntry({
        ingredientId: spices.ingredientId,
        ingredientAliasId: spices.aliasId,
        amount: 100,
        unit: "g",
        runOut: true,
      });

      await getTestDb().transaction(async (tx) => {
        await lockFoods(tx, [combined.ingredientId, herbs.ingredientId, spices.ingredientId]);
        await splitCatalogueIngredient(
          tx,
          combined.ingredientId,
          [
            { ingredientId: herbs.ingredientId, aliasId: herbs.aliasId, text: "herbs" },
            { ingredientId: spices.ingredientId, aliasId: spices.aliasId, text: "spices" },
          ],
          "together"
        );
      });

      expect(await entriesFor(householdId, herbs.ingredientId)).toEqual([
        { amount: 2, unit: "L", expiryDate: null, runOut: true },
      ]);
      expect(await entriesFor(householdId, spices.ingredientId)).toEqual([
        { amount: 100, unit: "g", expiryDate: null, runOut: true },
      ]);

      const [keptHerbs] = await getTestDb()
        .select({ id: pantryIngredients.id })
        .from(pantryIngredients)
        .where(eq(pantryIngredients.ingredientId, herbs.ingredientId));
      const [keptSpices] = await getTestDb()
        .select({ id: pantryIngredients.id })
        .from(pantryIngredients)
        .where(eq(pantryIngredients.ingredientId, spices.ingredientId));

      expect(keptHerbs?.id).toBe(herbsId);
      expect(keptSpices?.id).toBe(spicesId);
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

    it("keeps target id and known amount when both sides have run out during the upgrade", async () => {
      const milk = await mintTestFood(householdId, "upgrade-milk");
      const oldMilk = await legacyIngredient("old upgrade-milk");
      const milkTargetId = await seedEntry({
        ingredientId: milk.ingredientId,
        ingredientAliasId: milk.aliasId,
        runOut: true,
      });
      const oldMilkId = await seedEntry({
        ingredientId: oldMilk,
        ingredientAliasId: null,
        amount: 2,
        unit: "L",
        runOut: true,
      });

      await setPantryIngredientFood(oldMilkId, milk);
      expect(await entriesFor(householdId, milk.ingredientId)).toEqual([
        { amount: 2, unit: "L", expiryDate: null, runOut: true },
      ]);

      const [keptMilk] = await getTestDb()
        .select({ id: pantryIngredients.id })
        .from(pantryIngredients)
        .where(eq(pantryIngredients.ingredientId, milk.ingredientId));

      expect(keptMilk?.id).toBe(milkTargetId);

      const eggs = await mintTestFood(householdId, "upgrade-eggs");
      const oldEggs = await legacyIngredient("old upgrade-eggs");
      const eggsTargetId = await seedEntry({
        ingredientId: eggs.ingredientId,
        ingredientAliasId: eggs.aliasId,
        amount: 6,
        runOut: true,
      });
      const oldEggsId = await seedEntry({
        ingredientId: oldEggs,
        ingredientAliasId: null,
        amount: 12,
        runOut: true,
      });

      await setPantryIngredientFood(oldEggsId, eggs);
      expect(await entriesFor(householdId, eggs.ingredientId)).toEqual([
        { amount: 6, unit: null, expiryDate: null, runOut: true },
      ]);

      const [keptEggs] = await getTestDb()
        .select({ id: pantryIngredients.id })
        .from(pantryIngredients)
        .where(eq(pantryIngredients.ingredientId, eggs.ingredientId));

      expect(keptEggs?.id).toBe(eggsTargetId);
    });
  });

  describe("concurrency races", () => {
    type Hold = Parameters<typeof raceBehind>[0];

    const ORDERS = ["move first", "write first"] as const;

    /** Stops a merge after its tree lock; a Pantry write passes it. */
    const holdFoods =
      (...ids: string[]): Hold =>
      (tx) =>
        tx
          .select({ id: ingredients.id })
          .from(ingredients)
          .where(inArray(ingredients.id, ids))
          .for("key share");

    /** Stops a Pantry write of any of these foods after its tree lock; a move passes it. */
    const holdPantryFoods =
      (...ids: string[]): Hold =>
      async (tx) => {
        for (const id of ids) await holdLock(tx, `pantry:${id}`);
      };

    const merge = (source: Food, target: Food) => () =>
      getTestDb().transaction((tx) =>
        mergeCatalogueIngredients(tx, source.ingredientId, target.ingredientId)
      );

    const add =
      (
        entries: Array<{
          food: { ingredientId: string; aliasId: string | null };
          amount: number;
          unit: string;
          expiryDate: string;
        }>,
        owner = { userId, householdId }
      ) =>
      () =>
        addPantryIngredients(
          entries.map(({ food, ...entry }) => ({
            id: crypto.randomUUID(),
            ingredientAliasId: food.aliasId,
            ingredientId: food.ingredientId,
            ...entry,
          })),
          { ...owner, today: "2026-12-13" }
        );

    it.each(ORDERS)("a food merge races an add of the source food: %s", async (order) => {
      const target = await mintTestFood(householdId, "bread");
      const source = await mintTestFood(householdId, "brood");
      const loaf = { unit: "loaf", expiryDate: "2026-12-18" };

      await seedEntry({ ...loaf, ingredientId: target.ingredientId, amount: 1 });
      const move = merge(source, target);
      const write = add([{ ...loaf, food: source, amount: 2 }]);

      // Moved first, the source's spelling names the target, so the add folds there.
      const settled =
        order === "move first"
          ? await raceBehind(holdFoods(source.ingredientId, target.ingredientId), [move, write])
          : await raceBehind(holdPantryFoods(source.ingredientId), [write, move]);

      expect(settled.map((run) => run.status)).toEqual(["fulfilled", "fulfilled"]);
      expect(await entriesFor(householdId, target.ingredientId)).toEqual([
        { ...loaf, amount: 3, runOut: false },
      ]);
    });

    it.each(ORDERS)("a food merge races an add of the target food: %s", async (order) => {
      const target = await mintTestFood(householdId, "bread");
      const source = await mintTestFood(householdId, "brood");
      const loaf = { unit: "loaf", expiryDate: "2026-12-18" };

      await seedEntry({ ...loaf, ingredientId: source.ingredientId, amount: 1 });
      const move = merge(source, target);
      const write = add([{ ...loaf, food: target, amount: 2 }]);
      const settled =
        order === "move first"
          ? await raceBehind(holdFoods(source.ingredientId, target.ingredientId), [move, write])
          : await raceBehind(holdPantryFoods(target.ingredientId), [write, move]);

      expect(settled.map((run) => run.status)).toEqual(["fulfilled", "fulfilled"]);
      expect(await entriesFor(householdId, target.ingredientId)).toEqual([
        { ...loaf, amount: 3, runOut: false },
      ]);
    });

    it.each(ORDERS)("a household join races two-food adds: %s", async (order) => {
      const joiner = await createTestUser();
      const bystander = await createTestUser();
      const from = testHouseholdOf(joiner.id);
      const bystanderHouseholdId = testHouseholdOf(bystander.id);
      const grams = { unit: "g", expiryDate: "2026-12-18" };
      const bread = await mintTestFood(householdId, "bread");
      const milk = await mintTestFood(householdId, "milk");
      const seeded = (
        await Promise.all(["seeded a", "seeded b"].map((name) => createTestIngredient({ name })))
      ).map((food) => ({ ingredientId: food!.id, aliasId: null }));
      const joinerFoods = [await mintTestFood(from, "bread"), await mintTestFood(from, "milk")];

      // The joiner keeps both foods that merge by name and both shared seeded ones.
      await Promise.all(
        [...joinerFoods, ...seeded].map(({ ingredientId }) =>
          seedEntry({ ...grams, householdId: from, userId: joiner.id, ingredientId, amount: 1 })
        )
      );

      const join = () => joinHousehold(joiner.id, { householdId });
      const writes = [
        add([milk, bread].map((food) => ({ ...grams, food, amount: 2 }))),
        add(
          seeded.map((food) => ({ ...grams, food, amount: 5 })),
          { userId: bystander.id, householdId: bystanderHouseholdId }
        ),
      ];
      const settled =
        order === "move first"
          ? await raceBehind(
              (tx) =>
                tx
                  .select({ id: households.id })
                  .from(households)
                  .where(eq(households.id, householdId))
                  .for("key share"),
              [join, ...writes]
            )
          : await raceBehind(holdPantryFoods(bread.ingredientId, seeded[0]!.ingredientId), [
              ...writes,
              join,
            ]);

      expect(settled.map((run) => run.status)).toEqual(["fulfilled", "fulfilled", "fulfilled"]);
      expect(await getHouseholdIdForUser(joiner.id)).toBe(householdId);
      for (const { ingredientId } of [bread, milk]) {
        expect(await entriesFor(householdId, ingredientId)).toEqual([
          { ...grams, amount: 3, runOut: false },
        ]);
      }
      for (const { ingredientId } of seeded) {
        expect(await entriesFor(householdId, ingredientId)).toEqual([
          { ...grams, amount: 1, runOut: false },
        ]);
        expect(await entriesFor(bystanderHouseholdId, ingredientId)).toEqual([
          { ...grams, amount: 5, runOut: false },
        ]);
      }
    });

    it.each(ORDERS)("a spelling move races an add of that spelling: %s", async (order) => {
      const source = await mintTestFood(householdId, "dough");
      const target = await mintTestFood(householdId, "bread");
      const spelling = await addTestSpelling(source.ingredientId, "sourdough");
      // The add was resolved before the move: the spelling still on its first food.
      const write = add([
        {
          food: { ingredientId: source.ingredientId, aliasId: spelling },
          amount: 1,
          unit: "loaf",
          expiryDate: "2026-12-18",
        },
      ]);
      const move = () =>
        getTestDb().transaction(async (tx) => {
          await lockFoods(tx, [source.ingredientId, target.ingredientId]);
          await moveCatalogueAlias(tx, spelling, target.ingredientId);
        });
      const settled =
        order === "move first"
          ? await raceBehind(holdFoods(source.ingredientId, target.ingredientId), [move, write])
          : await raceBehind(holdPantryFoods(source.ingredientId), [write, move]);

      expect(settled.map((run) => run.status)).toEqual(["fulfilled", "fulfilled"]);
      expect(await entriesFor(householdId, source.ingredientId)).toEqual([]);
      const [entry] = await getTestDb()
        .select({ ingredientId: pantryIngredients.ingredientId })
        .from(pantryIngredients)
        .where(eq(pantryIngredients.ingredientAliasId, spelling));

      expect(entry?.ingredientId).toBe(target.ingredientId);
    });

    it.each(ORDERS)("a food merge races an entry edit and a two-food add: %s", async (order) => {
      const target = await mintTestFood(householdId, "bread");
      const source = await mintTestFood(householdId, "brood");
      const entryId = await seedEntry({
        ingredientId: source.ingredientId,
        ingredientAliasId: source.aliasId,
        amount: 1,
        unit: "loaf",
        expiryDate: "2026-12-18",
      });
      const move = merge(source, target);
      const edit = () =>
        savePantryFood(
          { id: entryId, entries: [{ id: entryId, version: 1, edit: { amount: 4 } }] },
          { userId, householdId, today: "2026-12-13" }
        );
      const write = add([
        { food: target, amount: 2, unit: "loaf", expiryDate: "2026-12-22" },
        { food: source, amount: 1, unit: "loaf", expiryDate: "2026-12-24" },
      ]);
      const settled =
        order === "move first"
          ? await raceBehind(holdFoods(source.ingredientId, target.ingredientId), [
              move,
              edit,
              write,
            ])
          : await raceBehind(holdPantryFoods(source.ingredientId), [edit, write, move]);

      expect(settled.map((run) => run.status)).toEqual(["fulfilled", "fulfilled", "fulfilled"]);
      expect(settled[order === "move first" ? 1 : 0]).toMatchObject({ value: { applied: true } });
      expect(await entriesFor(householdId, target.ingredientId)).toEqual([
        { amount: 4, unit: "loaf", expiryDate: "2026-12-18", runOut: false },
        { amount: 2, unit: "loaf", expiryDate: "2026-12-22", runOut: false },
        { amount: 1, unit: "loaf", expiryDate: "2026-12-24", runOut: false },
      ]);
    });

    describe("a save of two entries", () => {
      const soon = { unit: "loaf", expiryDate: "2026-12-18" };
      const later = { unit: "loaf", expiryDate: "2026-12-22" };
      const kept = (slot: typeof soon, amount: number) => ({ ...slot, amount, runOut: false });

      /** One loaf soon and two later, and a save that makes the first four and uses the others. */
      async function twoEntries(name: string) {
        const food = await mintTestFood(householdId, name);
        const spelled = { ingredientId: food.ingredientId, ingredientAliasId: food.aliasId };
        const first = await seedEntry({ ...spelled, ...soon, amount: 1 });
        const second = await seedEntry({ ...spelled, ...later, amount: 2 });
        const save = () =>
          savePantryFood(
            {
              id: first,
              entries: [
                { id: first, version: 1, edit: { amount: 4 } },
                { id: second, version: 1, used: true },
              ],
            },
            { userId, householdId, today: "2026-12-13" }
          );

        return { food, first, second, save };
      }

      /** Runs both in `order`, and checks the save applied, or was stale with nothing written. */
      async function race(
        order: (typeof ORDERS)[number],
        ingredientId: string,
        move: () => Promise<unknown>,
        save: () => Promise<unknown>,
        holdMove = holdPantryFoods(ingredientId)
      ) {
        const settled =
          order === "move first"
            ? await raceBehind(holdMove, [move, save])
            : (await raceBehind(holdPantryFoods(ingredientId), [save, move])).reverse();

        expect(settled.map((run) => run.status)).toEqual(["fulfilled", "fulfilled"]);
        expect(settled[1]).toMatchObject({ value: { applied: order === "write first" } });
      }

      it.each(ORDERS)("races an add to one of them: %s", async (order) => {
        const { food, save } = await twoEntries("bread");

        await race(order, food.ingredientId, add([{ ...soon, food, amount: 2 }]), save);
        expect(await entriesFor(householdId, food.ingredientId)).toEqual(
          order === "move first" ? [kept(soon, 3), kept(later, 2)] : [kept(soon, 6)]
        );
      });

      it.each(ORDERS)("races the food's removal: %s", async (order) => {
        const { food, first, save } = await twoEntries("bread");

        await race(order, food.ingredientId, () => removePantryFood(first, householdId), save);
        expect(await entriesFor(householdId, food.ingredientId)).toEqual([]);
      });

      it.each(ORDERS)("races a split of the food: %s", async (order) => {
        const { food, save } = await twoEntries("salt and pepper");
        const parts = [
          { ...(await mintTestFood(householdId, "salt")), text: "salt" },
          { ...(await mintTestFood(householdId, "pepper")), text: "pepper" },
        ];
        const foods = [food, ...parts].map(({ ingredientId }) => ingredientId);
        const split = () =>
          getTestDb().transaction(async (tx) => {
            await lockFoods(tx, foods);
            await splitCatalogueIngredient(tx, food.ingredientId, parts, "together");
          });

        await race(order, food.ingredientId, split, save, holdFoods(...foods));
        expect(await entriesFor(householdId, food.ingredientId)).toEqual([]);
        for (const { ingredientId } of parts) {
          expect(await entriesFor(householdId, ingredientId)).toEqual(
            order === "move first" ? [kept(soon, 1), kept(later, 2)] : [kept(soon, 4)]
          );
        }
      });

      it.each(ORDERS)("races a household that joins with the same food: %s", async (order) => {
        const { food, save } = await twoEntries("bread");
        const joiner = await createTestUser();
        const from = testHouseholdOf(joiner.id);
        const theirs = await mintTestFood(from, "bread");

        await seedEntry({
          ...soon,
          householdId: from,
          userId: joiner.id,
          ingredientId: theirs.ingredientId,
          ingredientAliasId: theirs.aliasId,
          amount: 2,
        });
        await race(
          order,
          food.ingredientId,
          () => joinHousehold(joiner.id, { householdId }),
          save,
          (tx) =>
            tx
              .select({ id: households.id })
              .from(households)
              .where(eq(households.id, householdId))
              .for("key share")
        );
        expect(await entriesFor(householdId, food.ingredientId)).toEqual(
          order === "move first" ? [kept(soon, 3), kept(later, 2)] : [kept(soon, 6)]
        );
      });
    });
  });
});
