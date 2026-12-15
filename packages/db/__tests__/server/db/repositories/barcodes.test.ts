// @vitest-environment node
/**
 * Barcodes (ADR-0042): an add teaches its household a code in its own transaction, the food
 * always and the size once; a code follows its food through every move; Open Food Facts' answer
 * is the instance's.
 */
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { holdLock } from "@norish/db/drizzle";
import {
  findHouseholdBarcode,
  findOpenFoodFactsProduct,
  findTaggedSeedFoods,
  saveOpenFoodFactsProduct,
} from "@norish/db/repositories/barcodes";
import { getHouseholdIdForUser, joinHousehold } from "@norish/db/repositories/households";
import {
  deleteCatalogueAlias,
  deleteCatalogueIngredient,
  deleteUnnamedOwnFoods,
} from "@norish/db/repositories/ingredient-catalogue";
import {
  lockFoods,
  mergeCatalogueIngredients,
  moveCatalogueAlias,
  splitCatalogueIngredient,
} from "@norish/db/repositories/ingredient-relocation";
import { addPantryIngredients } from "@norish/db/repositories/pantry";
import { householdBarcodes, ingredients } from "@norish/db/schema";

import {
  addTestSpelling,
  createTestIngredient,
  createTestUser,
  getTestDb,
  joinTestHousehold,
  mintTestFood,
  testHouseholdOf,
} from "../../../helpers/db-test-helpers";
import { raceBehind } from "../../../helpers/lock-race";
import { RepositoryTestBase } from "../../../helpers/repository-test-base";

const MILK = "5449000000996";
const BREAD = "8710400011776";
const CAN = { amount: 330, unit: "ml" };
const NO_SIZE = { amount: null, unit: null };

describe("barcodes", () => {
  const testBase = new RepositoryTestBase("test_barcodes");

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

  /** Add a food under `id`, teaching `code` with `size`. */
  const addScanned = (
    food: { ingredientId: string; aliasId: string | null },
    code: string,
    size: { amount: number | null; unit: string | null } = CAN,
    { id = crypto.randomUUID(), owner = { userId, householdId } } = {}
  ) =>
    addPantryIngredients(
      [{ id, ingredientId: food.ingredientId, ingredientAliasId: food.aliasId, amount: 5 }],
      { ...owner, today: "2026-12-15" },
      { code, size }
    );

  const barcodeOf = async (hId: string, code: string) => {
    const found = await findHouseholdBarcode(hId, code);

    return found && { ingredientId: found.ingredientId, amount: found.amount, unit: found.unit };
  };

  describe("teaching", () => {
    it("teaches the food always and the size only where the household had no answer", async () => {
      const milk = await mintTestFood(householdId, "milk");
      const oatMilk = await mintTestFood(householdId, "oat milk");

      await addScanned(milk, MILK);
      expect(await barcodeOf(householdId, MILK)).toEqual({
        ingredientId: milk.ingredientId,
        ...CAN,
      });

      await addScanned(oatMilk, MILK, { amount: 1, unit: "l" });
      expect(await barcodeOf(householdId, MILK)).toEqual({
        ingredientId: oatMilk.ingredientId,
        ...CAN,
      });
    });

    it("teaches nothing where an add places more than one food", async () => {
      const salt = await mintTestFood(householdId, "salt");
      const pepper = await mintTestFood(householdId, "pepper");

      await addPantryIngredients(
        [salt, pepper].map((food) => ({
          id: crypto.randomUUID(),
          ingredientId: food.ingredientId,
          ingredientAliasId: food.aliasId,
        })),
        { userId, householdId, today: "2026-12-15" },
        { code: MILK, size: CAN }
      );

      expect(await barcodeOf(householdId, MILK)).toBeNull();
    });

    it("keeps the spelling a code was taught by when its food is taught again", async () => {
      const dough = await mintTestFood(householdId, "dough");
      const bread = await mintTestFood(householdId, "bread");
      const sourdough = await addTestSpelling(dough.ingredientId, "sourdough");

      await addScanned({ ingredientId: dough.ingredientId, aliasId: sourdough }, BREAD);
      await addScanned(dough, BREAD);
      await getTestDb().transaction(async (tx) => {
        await lockFoods(tx, [dough.ingredientId, bread.ingredientId]);
        await moveCatalogueAlias(tx, sourdough, bread.ingredientId);
      });

      expect((await barcodeOf(householdId, BREAD))?.ingredientId).toBe(bread.ingredientId);
    });

    it("keeps a code with no size where its first answer gave none", async () => {
      const bread = await mintTestFood(householdId, "bread");

      await addScanned(bread, BREAD, NO_SIZE);
      expect(await barcodeOf(householdId, BREAD)).toEqual({
        ingredientId: bread.ingredientId,
        ...NO_SIZE,
      });
    });

    it("changes nothing when an add is sent again", async () => {
      const milk = await mintTestFood(householdId, "milk");
      const oatMilk = await mintTestFood(householdId, "oat milk");
      const first = crypto.randomUUID();

      await addScanned(milk, MILK, CAN, { id: first });
      await addScanned(oatMilk, MILK);
      await addScanned(milk, MILK, CAN, { id: first });

      expect((await barcodeOf(householdId, MILK))?.ingredientId).toBe(oatMilk.ingredientId);
    });

    it("teaches the food a merged spelling names now", async () => {
      const milk = await mintTestFood(householdId, "milk");
      const melk = await mintTestFood(householdId, "melk");

      await getTestDb().transaction((tx) =>
        mergeCatalogueIngredients(tx, melk.ingredientId, milk.ingredientId)
      );
      await addScanned(melk, MILK);

      const [taught] = await getTestDb()
        .select()
        .from(householdBarcodes)
        .where(eq(householdBarcodes.code, MILK));

      expect(taught).toMatchObject({
        ingredientId: milk.ingredientId,
        ingredientAliasId: melk.aliasId,
      });
    });

    it("holds when two members teach one new code at once", async () => {
      const housemate = await createTestUser();

      await joinTestHousehold(housemate.id, userId);
      const milk = await mintTestFood(householdId, "milk");
      const oatMilk = await mintTestFood(householdId, "oat milk");

      // Both adds wait on their food's lock, then insert the same code together.
      const settled = await raceBehind(
        async (tx) => {
          await holdLock(tx, `pantry:${milk.ingredientId}`);
          await holdLock(tx, `pantry:${oatMilk.ingredientId}`);
        },
        [
          () => addScanned(milk, MILK),
          () =>
            addScanned(
              oatMilk,
              MILK,
              { amount: 1, unit: "l" },
              {
                owner: { userId: housemate.id, householdId },
              }
            ),
        ]
      );

      expect(settled.map((run) => run.status)).toEqual(["fulfilled", "fulfilled"]);
      const rows = await getTestDb()
        .select()
        .from(householdBarcodes)
        .where(eq(householdBarcodes.householdId, householdId));

      expect(rows).toHaveLength(1);
      expect([milk.ingredientId, oatMilk.ingredientId]).toContain(rows[0]!.ingredientId);
    });
  });

  describe("households", () => {
    it("never reads another household's Barcode but shares Open Food Facts' answer", async () => {
      const other = await createTestUser();
      const otherHouseholdId = (await getHouseholdIdForUser(other.id))!;
      const milk = await mintTestFood(householdId, "milk");
      const answer = {
        code: MILK,
        productName: "Halfvolle melk",
        quantity: 1000,
        quantityUnit: "ml",
        ingredientTags: ["en:semi-skimmed-milk"],
      };

      await addScanned(milk, MILK);
      await saveOpenFoodFactsProduct(answer);
      await saveOpenFoodFactsProduct({ ...answer, productName: "Changed" });

      expect(await barcodeOf(otherHouseholdId, MILK)).toBeNull();
      expect(await findOpenFoodFactsProduct(MILK)).toEqual(answer);
    });

    it("finds the seeded foods an answer's tags name, with their ancestors", async () => {
      const dairy = await createTestIngredient({ name: "dairy", offId: "en:dairy" });
      const milk = await createTestIngredient({ name: "milk", offId: "en:milk" });

      await getTestDb()
        .update(ingredients)
        .set({ parentId: dairy!.id })
        .where(eq(ingredients.id, milk!.id));

      const found = await findTaggedSeedFoods(["en:milk", "en:unknown", "en:Agua"]);

      expect(found).toEqual([{ id: milk!.id, name: "milk", ancestorIds: [dairy!.id] }]);
    });
  });

  describe("following the food", () => {
    it("carries a code to the target of a food merge", async () => {
      const milk = await mintTestFood(householdId, "milk");
      const melk = await mintTestFood(householdId, "melk");

      await addScanned(melk, MILK);
      await getTestDb().transaction((tx) =>
        mergeCatalogueIngredients(tx, melk.ingredientId, milk.ingredientId)
      );

      expect((await barcodeOf(householdId, MILK))?.ingredientId).toBe(milk.ingredientId);
    });

    it("carries a code with its spelling when the spelling moves, leaving the food's others", async () => {
      const dough = await mintTestFood(householdId, "dough");
      const bread = await mintTestFood(householdId, "bread");
      const sourdough = await addTestSpelling(dough.ingredientId, "sourdough");

      await addScanned({ ingredientId: dough.ingredientId, aliasId: sourdough }, BREAD);
      await addScanned(dough, MILK);
      await getTestDb().transaction(async (tx) => {
        await lockFoods(tx, [dough.ingredientId, bread.ingredientId]);
        await moveCatalogueAlias(tx, sourdough, bread.ingredientId);
      });

      expect((await barcodeOf(householdId, BREAD))?.ingredientId).toBe(bread.ingredientId);
      expect((await barcodeOf(householdId, MILK))?.ingredientId).toBe(dough.ingredientId);
    });

    it("keeps a code when its spelling is removed, under the food's other spelling", async () => {
      const milk = await mintTestFood(householdId, "milk");
      const melk = await addTestSpelling(milk.ingredientId, "melk");

      await addScanned({ ingredientId: milk.ingredientId, aliasId: melk }, MILK);
      await getTestDb().transaction(async (tx) => {
        await lockFoods(tx, [milk.ingredientId]);
        await deleteCatalogueAlias(tx, melk);
      });

      const [row] = await getTestDb().select().from(householdBarcodes);

      expect(row).toMatchObject({
        ingredientId: milk.ingredientId,
        ingredientAliasId: milk.aliasId,
      });
    });

    it("forgets a code whose food is deleted or split", async () => {
      const milk = await mintTestFood(householdId, "milk");
      const saltPepper = await mintTestFood(householdId, "salt and pepper");
      const salt = await mintTestFood(householdId, "salt");
      const pepper = await mintTestFood(householdId, "pepper");

      await addScanned(milk, MILK);
      await addScanned(saltPepper, BREAD);
      await getTestDb().transaction(async (tx) => {
        await lockFoods(tx, [milk.ingredientId]);
        await deleteCatalogueIngredient(tx, milk.ingredientId);
      });
      await getTestDb().transaction(async (tx) => {
        await lockFoods(tx, [saltPepper.ingredientId, salt.ingredientId, pepper.ingredientId]);
        await splitCatalogueIngredient(
          tx,
          saltPepper.ingredientId,
          [
            { ...salt, text: "salt" },
            { ...pepper, text: "pepper" },
          ],
          "together"
        );
      });

      expect(await getTestDb().select().from(householdBarcodes)).toEqual([]);
    });

    it("keeps a food a code teaches from the unused sweep", async () => {
      const milk = await mintTestFood(householdId, "milk");

      await getTestDb().insert(householdBarcodes).values({
        householdId,
        code: MILK,
        ingredientId: milk.ingredientId,
      });
      await getTestDb().transaction((tx) => deleteUnnamedOwnFoods(tx, [milk.ingredientId]));

      expect((await barcodeOf(householdId, MILK))?.ingredientId).toBe(milk.ingredientId);
    });

    it("keeps the joined household's answer where both taught a code, and moves the joiner's others", async () => {
      const joiner = await createTestUser();
      const joinerHouseholdId = (await getHouseholdIdForUser(joiner.id))!;
      const milk = await mintTestFood(householdId, "milk");
      const joinerMilk = await mintTestFood(joinerHouseholdId, "melk");
      const joinerBread = await mintTestFood(joinerHouseholdId, "bread");
      const joinerOwner = { owner: { userId: joiner.id, householdId: joinerHouseholdId } };

      await addScanned(milk, MILK);
      await addScanned(joinerMilk, MILK, { amount: 1, unit: "l" }, joinerOwner);
      await addScanned(joinerBread, BREAD, NO_SIZE, joinerOwner);
      await joinHousehold(joiner.id, { householdId });

      expect(await barcodeOf(householdId, MILK)).toEqual({
        ingredientId: milk.ingredientId,
        ...CAN,
      });
      expect((await barcodeOf(householdId, BREAD))?.ingredientId).toBe(joinerBread.ingredientId);
    });
  });
});
