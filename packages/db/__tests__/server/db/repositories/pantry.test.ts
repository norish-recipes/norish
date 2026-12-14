// @vitest-environment node
/**
 * The Pantry at the database: a row that points at an Ingredient through the
 * alias the typed text resolved to, one Ingredient per household, read by the
 * household in one query, and kept by it when the member who typed it goes.
 */
import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import type { PantryFoodSaveInput } from "@norish/shared/contracts";
import { holdLock } from "@norish/db/drizzle";
import { ForeignHouseholdReferenceError } from "@norish/db/repositories/household-rows";
import { deleteAccount } from "@norish/db/repositories/households";
import {
  addPantryIngredients,
  listPantryIngredientsByHousehold,
  listPantrySuggestions,
  removePantryFood,
  savePantryFood,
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
import { raceBehind } from "../../../helpers/lock-race";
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

type EntryChange = PantryFoodSaveInput["entries"][number];

/** Save one food's changes, its first entry named, as the procedure does. */
const save = (
  userId: string,
  entries: EntryChange[],
  more: Partial<PantryFoodSaveInput> = {},
  householdId = testHouseholdOf(userId)
) =>
  savePantryFood(
    { id: entries[0]?.id ?? OLIVE, entries, ...more },
    { userId, householdId, today: TODAY }
  );

/** An entry used up, at the version it was added at unless it moved on. */
const used = (id: string, version = 1): EntryChange => ({ id, version, used: true });
const edited = (id: string, edit: EntryChange["edit"], version = 1): EntryChange => ({
  id,
  version,
  edit,
});
const STALE = { applied: false, stale: true, value: undefined };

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

    expect(again).toEqual({ item: held, created: false, updated: false, removedIds: [] });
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

    await expect(removePantryFood(OLIVE, testHouseholdOf(userId))).resolves.toEqual([OLIVE]);
    await expect(removePantryFood(OLIVE, testHouseholdOf(userId))).resolves.toEqual([]);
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
      await save(userId, [used(SALT)]);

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

    it("changes nothing for an add whose id is stored, and answers its entry", async () => {
      const householdId = testHouseholdOf(userId);
      const input = { userId, name: "flour", amount: PANTRY_AMOUNT_MAX, unit: "kilogram" };
      const { item } = await add(OLIVE, input);

      await expect(add(OLIVE, input)).resolves.toEqual({
        item,
        created: false,
        updated: false,
        removedIds: [],
      });
      await save(userId, [used(OLIVE)]);
      await expect(add(OLIVE, input)).resolves.toMatchObject({ item: { id: OLIVE, runOut: true } });
      expect(await listPantryIngredientsByHousehold(householdId)).toHaveLength(1);
    });

    it("changes none of a list's foods where the add was stored already", async () => {
      const householdId = testHouseholdOf(userId);
      const foods = await resolveIngredients(["milk", "eggs", "salt"], { userId, householdId });
      const send = () =>
        addPantryIngredients(
          foods.map((food, index) => ({
            // The server mints every id but the first anew for each send.
            id: index === 0 ? OLIVE : crypto.randomUUID(),
            ingredientAliasId: food!.aliasId,
            ingredientId: food!.ingredientId,
            amount: 2,
          })),
          { userId, householdId, today: TODAY }
        );
      const first = await send();
      const salt = first[2]!.item.id;

      await removePantryFood(salt, householdId);
      const again = await send();

      expect(again.map(({ item }) => item)).toEqual(first.slice(0, 2).map(({ item }) => item));
      expect(again.some(({ created, updated }) => created || updated)).toBe(false);
      expect(await listPantryIngredientsByHousehold(householdId)).toMatchObject([
        { name: "eggs", amount: 2 },
        { name: "milk", amount: 2 },
      ]);
    });

    it("refuses an add under another household's entry id", async () => {
      const stranger = await createTestUser();

      await add(OLIVE, { userId, name: "flour", amount: 2 });
      await expect(
        add(OLIVE, { userId: stranger.id, name: "flour", amount: 2 })
      ).rejects.toBeInstanceOf(ForeignHouseholdReferenceError);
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

      expect(removed.sort()).toEqual([OLIVE, SALT].sort());
      expect((await listPantryIngredientsByHousehold(householdId)).map((row) => row.id)).toEqual([
        THIRD,
      ]);
    });
  });

  describe("saving a food's changes", () => {
    const FRIDAY = "2026-12-18";
    const SUNDAY = "2026-12-20";
    const TUESDAY = "2026-12-22";
    const milk = (id: string, amount: number, expiryDate: string | null) =>
      add(id, { userId, name: "milk", amount, unit: "L", expiryDate });
    /** The household's entries, as the tests compare them. */
    const entries = async () =>
      (await listPantryIngredientsByHousehold(testHouseholdOf(userId)))
        .map(({ id, amount, expiryDate, runOut, version }) => [
          id,
          amount,
          runOut ? "run out" : expiryDate,
          version,
        ])
        .sort((a, b) => String(a[0]).localeCompare(String(b[0])));

    beforeEach(async () => {
      await milk(OLIVE, 2, FRIDAY);
      await milk(SALT, 3, SUNDAY);
      await milk(THIRD, 4, TUESDAY);
    });

    it("lands several changes whole: an edit, a use-up, and one left alone", async () => {
      const saved = await save(userId, [edited(OLIVE, { amount: 5 }), used(SALT)]);

      expect(saved).toMatchObject({
        applied: true,
        value: { updated: [{ id: OLIVE, name: "milk", amount: 5 }], added: [], removedIds: [SALT] },
      });
      expect(await entries()).toEqual([
        [OLIVE, 5, FRIDAY, 2],
        [THIRD, 4, TUESDAY, 1],
      ]);
    });

    it("changes nothing where one entry is stale", async () => {
      await save(userId, [edited(THIRD, { amount: 9 })]);
      const before = await entries();

      for (const stale of [edited(THIRD, { amount: 1 }), used(THIRD), used(crypto.randomUUID())]) {
        expect(await save(userId, [edited(OLIVE, { amount: 5 }), used(SALT), stale])).toEqual(
          STALE
        );
        expect(await entries()).toEqual(before);
      }
    });

    it("trades the dates of two entries, whatever else moves", async () => {
      await save(userId, [
        edited(OLIVE, { expiryDate: SUNDAY }),
        edited(SALT, { expiryDate: FRIDAY }),
        edited(THIRD, { expiryDate: "2000-01-01" }),
      ]);

      expect(await entries()).toEqual([
        [OLIVE, 2, SUNDAY, 2],
        [SALT, 3, FRIDAY, 2],
        [THIRD, 4, "2000-01-01", 2],
      ]);
    });

    it("folds an edit into the entry left alone there", async () => {
      const saved = await save(userId, [edited(OLIVE, { expiryDate: SUNDAY })]);

      expect(saved).toMatchObject({ value: { updated: [{ id: SALT }], removedIds: [OLIVE] } });
      expect(await entries()).toEqual([
        [SALT, 5, SUNDAY, 2],
        [THIRD, 4, TUESDAY, 1],
      ]);
    });

    it("leaves the last entry used as run out, and restocks it under the restock's id", async () => {
      await save(userId, [used(OLIVE), used(SALT), used(THIRD)]);
      expect(await entries()).toEqual([[THIRD, 4, "run out", 2]]);

      // Run out already is what another member asks for too.
      expect(await save(userId, [used(THIRD)])).toMatchObject({
        applied: true,
        value: { updated: [], added: [], removedIds: [] },
      });
      const restock = { id: crypto.randomUUID(), amount: 1, unit: "L", expiryDate: FRIDAY };

      expect(await save(userId, [], { id: THIRD, restock })).toMatchObject({
        value: { updated: [], added: [{ id: restock.id, runOut: false }], removedIds: [THIRD] },
      });
      expect(await entries()).toEqual([[restock.id, 1, FRIDAY, 1]]);
    });

    it("restocks beside an entry a housemate restocked first, under the client's id", async () => {
      const housemate = await createTestUser();
      const id = crypto.randomUUID();

      await joinTestHousehold(housemate.id, userId);
      expect(
        await save(housemate.id, [], {
          id: OLIVE,
          restock: { id, amount: 1, unit: "L", expiryDate: null },
        })
      ).toMatchObject({
        value: { updated: [], added: [{ id, userId: housemate.id, name: "milk" }] },
      });
      expect(await entries()).toHaveLength(4);
      // Its spelling comes with it, so it moves with the food's others.
      const aliases = await getTestDb()
        .selectDistinct({ id: pantryIngredients.ingredientAliasId })
        .from(pantryIngredients);

      expect(aliases).toEqual([{ id: expect.any(String) }]);
    });

    it("removes a food with its other changes, only as the member saw it", async () => {
      await add(crypto.randomUUID(), { userId, name: "bread" });
      const all = [edited(OLIVE, { amount: 9 }), used(SALT), { id: THIRD, version: 1 }];

      // One entry more than they saw, or one changed since.
      expect(await save(userId, all.slice(1), { remove: true })).toEqual(STALE);
      expect(
        await save(userId, [...all.slice(0, 2), { id: THIRD, version: 2 }], { remove: true })
      ).toEqual(STALE);
      expect(await entries()).toHaveLength(4);

      expect(await save(userId, all, { remove: true })).toMatchObject({
        value: { updated: [], added: [], removedIds: expect.arrayContaining([OLIVE, SALT, THIRD]) },
      });
      expect(await entries()).toHaveLength(1);

      expect(await save(userId, all, { remove: true })).toEqual(STALE);
    });

    it("refuses removing an entry a housemate folded into another, leaving that", async () => {
      await save(userId, [edited(OLIVE, { expiryDate: SUNDAY }), used(THIRD)]);
      const before = await entries();

      expect(await save(userId, [{ id: OLIVE, version: 1 }], { remove: true })).toEqual(STALE);
      expect(await entries()).toEqual(before);
    });

    it("refuses a save whose entries are of two foods, whichever it names", async () => {
      const salt = crypto.randomUUID();

      await add(salt, { userId, name: "salt", amount: 1 });
      const before = await entries();

      for (const [id, other] of [
        [OLIVE, salt],
        [salt, OLIVE],
      ] as const) {
        expect(await save(userId, [used(other)], { id })).toEqual(STALE);
        expect(await save(userId, [used(id), used(other)], { id })).toEqual(STALE);
        expect(
          await save(userId, [], { id, restock: { id: other, amount: 9, expiryDate: null } })
        ).toEqual(STALE);
      }
      expect(await entries()).toEqual(before);
    });

    it("refuses a restock under an entry's own id, or one of another household", async () => {
      const stranger = await createTestUser();
      const theirs = crypto.randomUUID();

      await add(theirs, { userId: stranger.id, name: "milk" });
      const before = await entries();
      const restock = { amount: 9, unit: "L", expiryDate: null };

      expect(await save(userId, [], { id: OLIVE, restock: { id: SALT, ...restock } })).toEqual(
        STALE
      );
      await expect(
        save(userId, [], { id: OLIVE, restock: { id: theirs, ...restock } })
      ).rejects.toThrow(ForeignHouseholdReferenceError);
      expect(await entries()).toEqual(before);
    });

    it("rolls all of a save back when a write fails partway", async () => {
      const before = await entries();

      // Removed and updated first, then more than the amount column holds.
      await expect(
        save(userId, [used(OLIVE), edited(SALT, { amount: 5 }), edited(THIRD, { amount: 1e12 })])
      ).rejects.toThrow();
      expect(await entries()).toEqual(before);
    });

    it("refuses another household's entries, one of them among its own too", async () => {
      const stranger = await createTestUser();
      const before = await entries();

      await expect(save(stranger.id, [used(OLIVE)])).rejects.toThrow(
        ForeignHouseholdReferenceError
      );
      await expect(removePantryFood(OLIVE, testHouseholdOf(stranger.id))).rejects.toThrow(
        ForeignHouseholdReferenceError
      );
      const own = crypto.randomUUID();

      await add(own, { userId: stranger.id, name: "milk" });
      await expect(save(stranger.id, [used(own), used(OLIVE)])).rejects.toThrow(
        ForeignHouseholdReferenceError
      );
      expect(await entries()).toEqual(before);
    });

    it("refuses what folds into more than an entry holds, changing nothing", async () => {
      await save(userId, [
        edited(OLIVE, { amount: PANTRY_AMOUNT_MAX }),
        edited(SALT, { amount: PANTRY_AMOUNT_MAX }),
      ]);
      const before = await entries();

      await expect(
        save(userId, [used(THIRD), edited(SALT, { expiryDate: FRIDAY }, 2)])
      ).rejects.toThrow(PantryAmountTooLargeError);
      await expect(milk(crypto.randomUUID(), PANTRY_AMOUNT_MAX, FRIDAY)).rejects.toThrow(
        PantryAmountTooLargeError
      );
      expect(await entries()).toEqual(before);
    });

    describe("at the same moment", () => {
      let housemate: string;

      beforeEach(async () => {
        housemate = (await createTestUser()).id;
        await joinTestHousehold(housemate, userId);
      });

      /** Both started while the test holds the food, so the second waits for the first. */
      const race = async (...saves: Array<() => ReturnType<typeof save>>) => {
        const [row] = await getTestDb().select().from(pantryIngredients).limit(1);
        const settled = await raceBehind(
          (tx) => holdLock(tx, `pantry:${row!.ingredientId}`),
          saves
        );

        return settled.map((run) =>
          run.status === "fulfilled" ? (run.value as { applied: boolean }).applied : run.reason
        );
      };
      const trade = () =>
        save(userId, [edited(OLIVE, { expiryDate: SUNDAY }), edited(SALT, { expiryDate: FRIDAY })]);
      const theirs = () => save(housemate, [used(SALT), edited(THIRD, { amount: 9 })]);

      it("lands the first of two saves that share an entry, and nothing of the second", async () => {
        expect(await race(trade, theirs)).toEqual([true, false]);
        expect(await entries()).toEqual([
          [OLIVE, 2, SUNDAY, 2],
          [SALT, 3, FRIDAY, 2],
          [THIRD, 4, TUESDAY, 1],
        ]);
      });

      it("lets a housemate's edit stand where a save of several waited behind it", async () => {
        expect(await race(theirs, trade)).toEqual([true, false]);
        expect(await entries()).toEqual([
          [OLIVE, 2, FRIDAY, 1],
          [THIRD, 9, TUESDAY, 2],
        ]);
      });

      it("keeps both of two saves that share none, folding on what the first left", async () => {
        expect(
          await race(
            () => save(userId, [edited(OLIVE, { expiryDate: TUESDAY })]),
            () => save(housemate, [edited(SALT, { expiryDate: TUESDAY })])
          )
        ).toEqual([true, true]);
        expect(await entries()).toEqual([[THIRD, 9, TUESDAY, 3]]);
      });

      it("leaves one run-out entry where two saves use the food up between them", async () => {
        expect(
          await race(
            () => save(userId, [used(OLIVE), used(THIRD)]),
            () => save(housemate, [used(SALT)])
          )
        ).toEqual([true, true]);
        expect(await entries()).toEqual([[SALT, 3, "run out", 2]]);
      });

      it("removes nothing where a housemate's restock took the entry's place meanwhile", async () => {
        await save(userId, [used(OLIVE), used(SALT), used(THIRD)]);
        const [row] = await getTestDb().select().from(pantryIngredients);
        const restock = { id: crypto.randomUUID(), amount: 1, unit: "L", expiryDate: FRIDAY };
        const settled = await raceBehind(
          (tx) => holdLock(tx, `pantry:${row!.ingredientId}`),
          [
            () => save(housemate, [], { id: THIRD, restock }),
            () => removePantryFood(THIRD, testHouseholdOf(userId)),
          ]
        );

        expect(settled).toMatchObject([
          { status: "fulfilled" },
          { status: "fulfilled", value: [] },
        ]);
        expect(await entries()).toEqual([[restock.id, 1, FRIDAY, 1]]);
      });
    });
  });
});
