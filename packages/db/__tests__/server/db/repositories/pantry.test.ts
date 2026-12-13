// @vitest-environment node
/**
 * The Pantry at the database: a row that points at an Ingredient through the
 * alias the typed text resolved to, one Ingredient per household, read by the
 * household in one query, and kept by it when the member who typed it goes.
 */
import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { ForeignHouseholdReferenceError } from "@norish/db/repositories/household-rows";
import { deleteAccount } from "@norish/db/repositories/households";
import {
  addPantryIngredients,
  editPantryIngredient,
  listPantryIngredientsByHousehold,
  listPantrySuggestions,
  removePantryFood,
  useUpPantryIngredient,
} from "@norish/db/repositories/pantry";
import { ingredients, pantryIngredients, recipes } from "@norish/db/schema";
import { PANTRY_AMOUNT_MAX, PantryAmountTooLargeError } from "@norish/shared/lib/pantry";

// @boundaries-ignore shared-server depends on db, so db's tests reach its resolver by path
import {
  resolveIngredients,
  resolveLineFoods,
} from "../../../../../shared-server/src/ingredients/resolver";
import {
  createTestUser,
  getTestDb,
  insertTestRecipeLine,
  joinTestHousehold,
  testHouseholdOf,
} from "../../../helpers/db-test-helpers";
import { RepositoryTestBase } from "../../../helpers/repository-test-base";

const OLIVE = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const SALT = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const THIRD = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const TODAY = "2026-12-13";

/** Add what a member typed, resolved first as the procedure does. */
async function add(
  id: string,
  input: {
    userId: string;
    name: string;
    amount?: number | null;
    unit?: string | null;
    expiryDate?: string | null;
    today?: string;
  }
) {
  const [resolved] = await resolveIngredients([input.name], {
    userId: input.userId,
    householdId: testHouseholdOf(input.userId),
  });
  const [added] = await addPantryIngredients(
    [
      {
        id,
        ingredientAliasId: resolved!.aliasId,
        ingredientId: resolved!.ingredientId,
        amount: input.amount,
        unit: input.unit,
        expiryDate: input.expiryDate,
      },
    ],
    {
      userId: input.userId,
      householdId: testHouseholdOf(input.userId),
      today: input.today ?? TODAY,
    }
  );

  return added!;
}

describe("pantry ingredients", () => {
  const testBase = new RepositoryTestBase("test_pantry");

  let userId: string;

  beforeAll(async () => {
    await testBase.setup();
  });

  beforeEach(async () => {
    const [user] = await testBase.beforeEachTest();

    userId = user.id;
  });

  afterAll(async () => {
    await testBase.teardown();
  });

  it("points at an Ingredient, minting it where Norish has none", async () => {
    const { item } = await add(OLIVE, {
      userId,
      name: "  Olive Oil ",
    });

    expect(item).toMatchObject({
      id: OLIVE,
      userId,
      name: "Olive Oil",
    });

    // The name is the Ingredient's, not the row's own.
    const [row] = await getTestDb()
      .select()
      .from(ingredients)
      .where(eq(ingredients.id, item.ingredientId));

    expect(row).toMatchObject({ name: "Olive Oil" });
  });

  it("takes the Ingredient a recipe already has, rather than a second one", async () => {
    const [known] = await resolveIngredients(["Olive Oil"], {
      userId,
      householdId: testHouseholdOf(userId),
    });
    const { item } = await add(OLIVE, {
      userId,
      name: "olive oil",
    });

    expect(item.ingredientId).toBe(known!.ingredientId);
    await expect(
      getTestDb()
        .select()
        .from(ingredients)
        .where(eq(sql`lower(${ingredients.name})`, "olive oil"))
    ).resolves.toHaveLength(1);
  });

  it("holds one Ingredient per household, and answers with the one it holds", async () => {
    const { item: held } = await add(OLIVE, {
      userId,
      name: "Olive Oil",
    });
    const again = await add(SALT, {
      userId,
      name: "olive  oil!",
    });

    expect(again).toEqual({ item: held, created: false, updated: false });
    await expect(listPantryIngredientsByHousehold(testHouseholdOf(userId))).resolves.toHaveLength(
      1
    );
  });

  it("answers a housemate with the item the household already has", async () => {
    const housemate = await createTestUser();

    await joinTestHousehold(housemate.id, userId);

    await add(OLIVE, { userId, name: "Olive Oil" });

    const { item, created } = await add(SALT, {
      userId: housemate.id,
      name: "olive oil",
    });

    expect(created).toBe(false);
    expect(item.id).toBe(OLIVE);
  });

  it("gives two members adding one name at the same moment one item between them", async () => {
    const housemate = await createTestUser();

    await joinTestHousehold(housemate.id, userId);

    // Two connections open and idle first, so neither add spends the other's
    // whole transaction waiting for one. Then neither can see the other's row
    // when it looks; the lock makes the second wait for the first, and then
    // find what it wrote.
    await Promise.all([
      listPantryIngredientsByHousehold(testHouseholdOf(userId)),
      listPantryIngredientsByHousehold(testHouseholdOf(userId)),
    ]);
    const [mine, theirs] = await Promise.all([
      add(OLIVE, { userId, name: "Olive Oil" }),
      add(SALT, { userId: housemate.id, name: "olive oil!" }),
    ]);

    expect([mine.created, theirs.created].sort()).toEqual([false, true]);
    expect(mine.item.id).toBe(theirs.item.id);
    await expect(listPantryIngredientsByHousehold(testHouseholdOf(userId))).resolves.toHaveLength(
      1
    );
  });

  it("puts several Ingredients in together, or none", async () => {
    const [olive] = await resolveIngredients(["olive oil"], {
      userId,
      householdId: testHouseholdOf(userId),
    });

    await expect(
      addPantryIngredients(
        [
          { id: OLIVE, ingredientAliasId: olive!.aliasId, ingredientId: olive!.ingredientId },
          { id: SALT, ingredientAliasId: null, ingredientId: crypto.randomUUID() },
        ],
        { userId, householdId: testHouseholdOf(userId), today: TODAY }
      )
    ).rejects.toThrow();
    await expect(listPantryIngredientsByHousehold(testHouseholdOf(userId))).resolves.toEqual([]);
  });

  it("reads the whole household's Pantry in one query, by name", async () => {
    const housemate = await createTestUser();
    const stranger = await createTestUser();

    await joinTestHousehold(housemate.id, userId);
    await add(SALT, { userId, name: "Salt" });
    await add(OLIVE, {
      userId: housemate.id,
      name: "olive oil",
    });

    const items = await listPantryIngredientsByHousehold(testHouseholdOf(userId));

    expect(items.map((item) => item.name)).toEqual(["olive oil", "Salt"]);
    await expect(listPantryIngredientsByHousehold(testHouseholdOf(stranger.id))).resolves.toEqual(
      []
    );
  });

  it("removes a food, and says so only the first time", async () => {
    await add(OLIVE, { userId, name: "Olive Oil" });

    await expect(removePantryFood(OLIVE, testHouseholdOf(userId))).resolves.toMatchObject({
      value: [OLIVE],
    });
    await expect(removePantryFood(OLIVE, testHouseholdOf(userId))).resolves.toMatchObject({
      applied: true,
      value: [],
    });
    await expect(listPantryIngredientsByHousehold(testHouseholdOf(userId))).resolves.toEqual([]);
  });

  it("goes with the Ingredient it points at", async () => {
    const db = getTestDb();
    const { item } = await add(OLIVE, {
      userId,
      name: "Olive Oil",
    });

    await db.delete(ingredients).where(eq(ingredients.id, item.ingredientId));

    await expect(listPantryIngredientsByHousehold(testHouseholdOf(userId))).resolves.toEqual([]);
  });

  it("stays with the household when the member who typed it is deleted", async () => {
    const housemate = await createTestUser();

    await joinTestHousehold(housemate.id, userId);
    await add(OLIVE, { userId: housemate.id, name: "Olive Oil" });
    await deleteAccount(housemate.id);

    await expect(
      getTestDb()
        .select({ householdId: pantryIngredients.householdId, userId: pantryIngredients.userId })
        .from(pantryIngredients)
        .where(eq(pantryIngredients.id, OLIVE))
    ).resolves.toEqual([{ householdId: testHouseholdOf(userId), userId: null }]);
  });

  describe("From your recipes", () => {
    /** A recipe owned by a member, its lines resolved as a recipe save resolves them. */
    async function recipe(ownerId: string, lines: string[]) {
      const db = getTestDb();
      const [row] = await db
        .insert(recipes)
        .values({ userId: ownerId, name: "Soup" })
        .returning({ id: recipes.id });
      const foods = lines.filter((line) => !line.startsWith("#"));
      const resolved = await resolveLineFoods(
        foods.map((line) => line.replace(/\(id:.*\)$/, "").replace(/[[\]]/g, "")),
        { userId: ownerId, householdId: testHouseholdOf(ownerId) }
      );

      for (const [order, name] of lines.entries()) {
        const line = resolved[foods.indexOf(name)];

        await insertTestRecipeLine(
          { recipeId: row!.id, name, order: String(order), joined: line?.joined },
          line?.foods.map((food) => food.aliasId)
        );
      }
    }

    const offered = async (memberId: string) =>
      (await listPantrySuggestions(testHouseholdOf(memberId))).map(({ name, recipeCount }) => [
        name,
        recipeCount,
      ]);

    it("ranks the foods by how many of the household's recipes name them, once each", async () => {
      await recipe(userId, ["onion", "garlic", "onion, diced"]);
      await recipe(userId, ["onion", "rice"]);

      expect(await offered(userId)).toEqual([
        ["onion", 2],
        ["garlic", 1],
        ["rice", 1],
      ]);
    });

    it("counts only recipes the household's members own", async () => {
      const housemate = await createTestUser();
      const stranger = await createTestUser();

      await joinTestHousehold(housemate.id, userId);
      await recipe(userId, ["garlic"]);
      await recipe(housemate.id, ["garlic", "rice"]);
      await recipe(stranger.id, ["rice", "saffron"]);

      expect(await offered(userId)).toEqual([
        ["garlic", 2],
        ["rice", 1],
      ]);
    });

    it("counts every food a line names", async () => {
      await resolveIngredients(["zout", "peper"], { userId, householdId: testHouseholdOf(userId) });
      await recipe(userId, ["zout en peper"]);

      expect(await offered(userId)).toEqual([
        ["peper", 1],
        ["zout", 1],
      ]);
    });

    it("never counts a line that names no food", async () => {
      await recipe(userId, [
        "# For the sauce",
        "[pizza dough](id:7e300351-13a4-4bfb-8b40-7a1a5a5f8d01)",
        "basil",
      ]);

      expect(await offered(userId)).toEqual([["basil", 1]]);
    });

    it("does not suggest expired or run-out foods", async () => {
      await recipe(userId, ["olive oil", "salt", "rice"]);
      await add(OLIVE, { userId, name: "olive oil", expiryDate: "2026-12-12" });
      await add(SALT, { userId, name: "salt" });
      await useUpPantryIngredient(SALT, testHouseholdOf(userId));

      expect(await offered(userId)).toEqual([["rice", 1]]);
    });

    it("leaves out what the Pantry covers: the same food, or a food a kept kind of it is", async () => {
      await recipe(userId, ["onion", "olive oil", "rice"]);
      await add(OLIVE, { userId, name: "olive oil" });

      const { item: red } = await add(SALT, { userId, name: "red onion" });
      const [onion] = await resolveIngredients(["onion"], {
        userId,
        householdId: testHouseholdOf(userId),
      });

      await getTestDb()
        .update(ingredients)
        .set({ parentId: onion!.ingredientId })
        .where(eq(ingredients.id, red.ingredientId));

      expect(await offered(userId)).toEqual([["rice", 1]]);
    });
  });

  describe("entries and folding", () => {
    it("holds several entries per food across dates and units, and folds matching slots", async () => {
      const householdId = testHouseholdOf(userId);
      const first = await add(OLIVE, {
        userId,
        name: "bread",
        amount: 2,
        unit: "loaf",
        expiryDate: "2026-12-18",
        today: TODAY,
      });
      const folded = await add(SALT, {
        userId,
        name: "bread",
        amount: 1,
        unit: "Loaf",
        expiryDate: "2026-12-18",
        today: TODAY,
      });
      const later = await add(THIRD, {
        userId,
        name: "bread",
        amount: 1,
        unit: "loaf",
        expiryDate: "2026-12-22",
        today: TODAY,
      });

      expect(first).toMatchObject({
        created: true,
        updated: false,
        item: { id: OLIVE, amount: 2, unit: "loaf", expiryDate: "2026-12-18", runOut: false },
      });
      expect(folded).toMatchObject({
        created: false,
        updated: true,
        item: {
          id: OLIVE,
          amount: 3,
          unit: "loaf",
          expiryDate: "2026-12-18",
          runOut: false,
          version: 2,
        },
      });
      expect(later).toMatchObject({
        created: true,
        updated: false,
        item: { id: THIRD, amount: 1, unit: "loaf", expiryDate: "2026-12-22", runOut: false },
      });

      // A plain add on an unexpired dated food changes nothing.
      const plain = await add(crypto.randomUUID(), { userId, name: "bread", today: TODAY });

      expect(plain).toMatchObject({ created: false, updated: false, item: { id: OLIVE } });
      expect(await listPantryIngredientsByHousehold(householdId)).toHaveLength(2);
    });

    it("adds a plain entry beside an expired one, and lets an amount upgrade a plain entry", async () => {
      const householdId = testHouseholdOf(userId);

      await add(OLIVE, {
        userId,
        name: "bread",
        amount: 1,
        unit: "loaf",
        expiryDate: "2026-12-10",
        today: TODAY,
      });
      const plain = await add(SALT, { userId, name: "bread", today: TODAY });

      expect(plain).toMatchObject({
        created: true,
        updated: false,
        item: { id: SALT, amount: null, unit: null, expiryDate: null, runOut: false },
      });

      // "2 bread" on top of plain "bread" gives that entry the amount 2 instead of a third row.
      const counted = await add(THIRD, { userId, name: "bread", amount: 2, today: TODAY });

      expect(counted).toMatchObject({
        created: false,
        updated: true,
        item: { id: SALT, amount: 2, unit: null, expiryDate: null, version: 2 },
      });
      expect(await listPantryIngredientsByHousehold(householdId)).toHaveLength(2);
    });

    it("sums two concurrent amounted adds of the same slot into one entry", async () => {
      const housemate = await createTestUser();

      await joinTestHousehold(housemate.id, userId);

      const householdId = testHouseholdOf(userId);
      const [bread] = await resolveIngredients(["bread"], { userId, householdId });

      // Warm two pool connections so both transactions start together and race on lockPantryFood.
      await Promise.all([
        listPantryIngredientsByHousehold(householdId),
        listPantryIngredientsByHousehold(householdId),
      ]);

      const [[mine], [theirs]] = await Promise.all([
        addPantryIngredients(
          [
            {
              id: OLIVE,
              ingredientAliasId: bread!.aliasId,
              ingredientId: bread!.ingredientId,
              amount: 2,
              unit: "loaf",
              expiryDate: "2026-12-18",
            },
          ],
          { userId, householdId, today: TODAY }
        ),
        addPantryIngredients(
          [
            {
              id: SALT,
              ingredientAliasId: bread!.aliasId,
              ingredientId: bread!.ingredientId,
              amount: 1,
              unit: "loaf",
              expiryDate: "2026-12-18",
            },
          ],
          { userId: housemate.id, householdId, today: TODAY }
        ),
      ]);

      expect([mine!.created, theirs!.created].sort()).toEqual([false, true]);
      expect([mine!.updated, theirs!.updated].sort()).toEqual([false, true]);
      expect(mine!.item.id).toBe(theirs!.item.id);

      const rows = await listPantryIngredientsByHousehold(householdId);

      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({
        amount: 3,
        unit: "loaf",
        expiryDate: "2026-12-18",
        runOut: false,
        version: 2,
      });
    });

    it("edits an entry, refuses stale versions, and folds colliding edits into their sibling", async () => {
      const householdId = testHouseholdOf(userId);
      const stranger = await createTestUser();

      await add(OLIVE, {
        userId,
        name: "bread",
        amount: 2,
        unit: "loaf",
        expiryDate: "2026-12-18",
        today: TODAY,
      });
      await add(SALT, {
        userId,
        name: "bread",
        amount: 1,
        unit: "loaf",
        expiryDate: "2026-12-22",
        today: TODAY,
      });

      // Another household cannot edit it, use it up or remove it.
      const theirs = testHouseholdOf(stranger.id);

      for (const write of [
        () => editPantryIngredient(OLIVE, theirs, { amount: 5 }, 1),
        () => useUpPantryIngredient(OLIVE, theirs, 1),
        () => removePantryFood(OLIVE, theirs),
        () => removePantryFood(OLIVE, theirs, { entries: [{ id: OLIVE, version: 1 }] }),
      ]) {
        await expect(write()).rejects.toThrow(ForeignHouseholdReferenceError);
      }

      // Normal in-place edit increments version.
      const edited = await editPantryIngredient(OLIVE, householdId, { amount: 3 }, 1);

      expect(edited).toMatchObject({
        applied: true,
        stale: false,
        value: { removedId: null, item: { id: OLIVE, amount: 3, version: 2 } },
      });

      // Replaying an edit with the old version is refused as stale.
      expect(await editPantryIngredient(OLIVE, householdId, { amount: 9 }, 1)).toEqual({
        applied: false,
        stale: true,
        value: undefined,
      });

      // Editing the second entry onto the first's date folds them together and deletes the second.
      const folded = await editPantryIngredient(SALT, householdId, { expiryDate: "2026-12-18" }, 1);

      expect(folded).toMatchObject({
        applied: true,
        stale: false,
        value: {
          removedId: SALT,
          item: { id: OLIVE, amount: 4, unit: "loaf", expiryDate: "2026-12-18", version: 3 },
        },
      });
      expect(await listPantryIngredientsByHousehold(householdId)).toHaveLength(1);
    });

    it("uses up entries, turns the last into a run-out entry, and restocks under its id", async () => {
      const householdId = testHouseholdOf(userId);

      await add(OLIVE, {
        userId,
        name: "milk",
        amount: 1,
        unit: "L",
        expiryDate: "2026-12-18",
        today: TODAY,
      });
      await add(SALT, {
        userId,
        name: "milk",
        amount: 2,
        unit: "L",
        expiryDate: "2026-12-20",
        today: TODAY,
      });

      // At another version than the entry's, it changes nothing.
      expect(await useUpPantryIngredient(OLIVE, householdId, 9)).toEqual({ action: "stale" });

      // First use-up deletes the entry because another remains.
      expect(await useUpPantryIngredient(OLIVE, householdId)).toEqual({
        action: "deleted",
        removedId: OLIVE,
      });

      // Second use-up turns the last entry into a run-out entry keeping amount and unit, clearing date.
      const ranOut = await useUpPantryIngredient(SALT, householdId);

      expect(ranOut).toMatchObject({
        action: "runOut",
        item: {
          id: SALT,
          amount: 2,
          unit: "L",
          expiryDate: null,
          runOut: true,
          version: 2,
        },
      });

      // Using up an already run-out entry is a no-op, at whatever version it was seen.
      expect(await useUpPantryIngredient(SALT, householdId, 1)).toEqual({ action: "noop" });

      // Restocking reuses the run-out entry's id and replaces its old amount.
      const restocked = await add(THIRD, {
        userId,
        name: "milk",
        amount: 1,
        unit: "L",
        expiryDate: "2026-12-25",
        today: TODAY,
      });

      expect(restocked).toMatchObject({
        created: false,
        updated: true,
        item: {
          id: SALT,
          amount: 1,
          unit: "L",
          expiryDate: "2026-12-25",
          runOut: false,
          version: 3,
        },
      });
      expect(await listPantryIngredientsByHousehold(householdId)).toHaveLength(1);
    });

    it("removes all entries of a food in the household without touching other foods", async () => {
      const householdId = testHouseholdOf(userId);

      await add(OLIVE, {
        userId,
        name: "bread",
        amount: 1,
        unit: "loaf",
        expiryDate: "2026-12-18",
        today: TODAY,
      });

      await add(SALT, {
        userId,
        name: "bread",
        amount: 1,
        unit: "loaf",
        expiryDate: "2026-12-22",
        today: TODAY,
      });
      await add(THIRD, { userId, name: "salt", today: TODAY });

      const removed = await removePantryFood(SALT, householdId);

      expect(removed.value?.sort()).toEqual([OLIVE, SALT].sort());
      expect((await listPantryIngredientsByHousehold(householdId)).map((row) => row.id)).toEqual([
        THIRD,
      ]);
    });

    const FRIDAY = { amount: 1, unit: "L", expiryDate: "2026-12-18" };
    const SUNDAY = { ...FRIDAY, expiryDate: "2026-12-20" };

    it("answers stale for a use-up of an entry that folded away, keeping what it became", async () => {
      const householdId = testHouseholdOf(userId);

      await add(OLIVE, { userId, name: "milk", ...FRIDAY });
      await add(SALT, { userId, name: "milk", ...SUNDAY });
      await editPantryIngredient(OLIVE, householdId, { expiryDate: "2026-12-20" }, 1);

      expect(await useUpPantryIngredient(OLIVE, householdId, 1)).toEqual({ action: "stale" });
      expect(await listPantryIngredientsByHousehold(householdId)).toMatchObject([
        { id: SALT, amount: 2 },
      ]);
    });

    it("removes a food only as the member saw it", async () => {
      const householdId = testHouseholdOf(userId);
      const seen = (...entries: Array<[string, number]>) => ({
        entries: entries.map(([id, version]) => ({ id, version })),
      });
      const stale = { applied: false, stale: true };

      await add(OLIVE, { userId, name: "milk", ...FRIDAY });
      await useUpPantryIngredient(OLIVE, householdId, 1);
      // A housemate restocks it under the same id.
      await add(SALT, { userId, name: "milk", ...FRIDAY, amount: 4 });
      expect(await removePantryFood(OLIVE, householdId, seen([OLIVE, 2]))).toMatchObject(stale);

      // Or adds another entry beside the one seen.
      await add(THIRD, { userId, name: "milk", ...SUNDAY });
      expect(await removePantryFood(OLIVE, householdId, seen([OLIVE, 3]))).toMatchObject(stale);
      expect(await listPantryIngredientsByHousehold(householdId)).toMatchObject([
        { id: OLIVE, amount: 4 },
        { id: THIRD, amount: 1 },
      ]);

      // The entry it names is used up, another it saw is not.
      await useUpPantryIngredient(THIRD, householdId, 1);
      expect(
        await removePantryFood(THIRD, householdId, seen([OLIVE, 3], [THIRD, 1]))
      ).toMatchObject(stale);

      const removal = () => removePantryFood(OLIVE, householdId, seen([OLIVE, 3]));

      expect(await removal()).toMatchObject({ applied: true, value: [OLIVE] });
      expect(await listPantryIngredientsByHousehold(householdId)).toEqual([]);
      // Again, it is what the write asked for; a tentative entry not there was folded into another.
      expect(await removal()).toMatchObject({ applied: true, value: [] });
      expect(
        await removePantryFood(SALT, householdId, { ...seen([SALT, 1]), tentative: true })
      ).toMatchObject(stale);
      expect(await removePantryFood(SALT, householdId, { tentative: true })).toMatchObject(stale);
      // One that is there goes, with nothing said of what was seen.
      await add(SALT, { userId, name: "milk", ...FRIDAY });
      expect(await removePantryFood(SALT, householdId, { tentative: true })).toMatchObject({
        applied: true,
        value: [SALT],
      });
    });

    it("refuses an add or an edit that folds into more than an entry holds", async () => {
      const householdId = testHouseholdOf(userId);
      const most = { userId, name: "milk", ...FRIDAY, amount: PANTRY_AMOUNT_MAX };

      await add(OLIVE, most);
      await expect(add(SALT, most)).rejects.toThrow(PantryAmountTooLargeError);
      await add(SALT, { ...most, expiryDate: "2026-12-20" });
      await expect(
        editPantryIngredient(SALT, householdId, { expiryDate: "2026-12-18" }, 1)
      ).rejects.toThrow(PantryAmountTooLargeError);
      expect(await listPantryIngredientsByHousehold(householdId)).toMatchObject([
        { amount: PANTRY_AMOUNT_MAX, version: 1 },
        { amount: PANTRY_AMOUNT_MAX, version: 1 },
      ]);
    });
  });
});
