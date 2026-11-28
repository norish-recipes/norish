// @vitest-environment node
/** The household lists through their router (ADR-0043): a member changes the household's entries,
 * an admin the instance's Cuisines, nobody the built-in Categories, and another household nothing. */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import type { User } from "@norish/shared/contracts";
import type { listsRealtime } from "@norish/shared/contracts/realtime/lists";

import type { FakeRealtimeDomain } from "../mocks/realtime";
import { RepositoryTestBase } from "../../../db/__tests__/helpers/repository-test-base";

vi.mock("@norish/db/repositories/household-shares", () => import("../mocks/household-shares"));
vi.mock("@norish/shared-server/realtime/lists", () => import("../mocks/realtime/lists"));
vi.mock("@norish/shared-server/realtime/config", () => import("../mocks/realtime/config"));
vi.mock("@norish/shared-server/realtime/households", () => import("../mocks/realtime/households"));

describe("the lists router", () => {
  const testBase = new RepositoryTestBase("test_lists_router");
  let helpers: typeof import("../../../db/__tests__/helpers/db-test-helpers");
  let listsRouter: typeof import("../../src/routers/lists").listsRouter;
  let households: typeof import("@norish/db/repositories/households");
  let serverConfig: typeof import("@norish/db/repositories/server-config");
  let realtime: FakeRealtimeDomain<typeof listsRealtime>;
  let member: User;
  let housemate: User;
  let admin: User;

  beforeAll(async () => {
    await testBase.setup();
    helpers = await import("../../../db/__tests__/helpers/db-test-helpers");
    ({ listsRouter } = await import("../../src/routers/lists"));
    households = await import("@norish/db/repositories/households");
    serverConfig = await import("@norish/db/repositories/server-config");
    realtime = (await import("@norish/shared-server/realtime/lists")).lists as FakeRealtimeDomain<
      typeof listsRealtime
    >;
  });

  beforeEach(async () => {
    const [stored] = await testBase.beforeEachTest();
    const asUser = (row: { id: string; name: string | null }, isServerAdmin = false) =>
      ({ ...row, isServerAdmin }) as User;

    member = asUser(stored);
    housemate = asUser(await helpers.createTestUser());
    admin = asUser(await helpers.createTestUser(), true);
    // `lists.usage` asks the database, not the session, whether the caller is an admin.
    await (await import("@norish/db/repositories/users")).setUserAsOwnerAndAdmin(admin.id);
    await helpers.joinTestHousehold(housemate.id, member.id);
    await serverConfig.deleteConfig("recipe_permission_policy");
    realtime.reset();
  });

  afterAll(async () => {
    await testBase.teardown();
  });

  const asStranger = (row: { id: string; name: string | null }) =>
    ({ ...row, isServerAdmin: false }) as User;

  async function as(user: User) {
    const household = await households.getHouseholdForUser(user.id);

    return listsRouter.createCaller({
      user,
      household: household && {
        id: household.id,
        name: household.name,
        users: household.users.map(({ id, name }) => ({ id, name: name ?? "" })),
      },
      connectionId: null,
      operationId: null,
    } as never);
  }

  it("lets every member add, rename, merge and delete the household's entries", async () => {
    const mine = await as(member);
    const theirs = await as(housemate);
    const { entry: soja, created } = await mine.add({ kind: "tag", name: "soja" });
    const { entry: soy } = await theirs.add({ kind: "tag", name: "Soy" });

    expect(created).toBe(true);
    expect(await theirs.add({ kind: "tag", name: "SOJA" })).toEqual({
      created: false,
      entry: soja,
    });
    expect(await theirs.list({ kind: "tag" })).toEqual([
      { ...soja, recipeCount: 0, editable: true },
      { ...soy, recipeCount: 0, editable: true },
    ]);
    const renamed = await theirs.rename({ kind: "tag", id: soja.id, version: 1, name: "Soja" });

    expect(renamed).toMatchObject({ stale: false, merged: false, entry: { name: "Soja" } });
    // A delete confirmed against the entry as it was before the rename changes nothing.
    expect(await mine.delete({ kind: "tag", id: soja.id, version: 1 })).toEqual({ stale: true });
    expect(
      await mine.merge({
        kind: "tag",
        source: { id: soy.id, version: 1 },
        target: { id: soja.id, version: 2 },
      })
    ).toMatchObject({ stale: false, entry: { id: soja.id, version: 3 } });
    expect(await mine.delete({ kind: "tag", id: soja.id, version: 3 })).toEqual({
      stale: false,
      detached: 0,
    });
    expect(await mine.list({ kind: "tag" })).toEqual([]);
    expect(realtime.published.map(({ event, target }) => [event, target])).toEqual(
      Array(5).fill([
        "changed",
        { viewPolicy: "everyone", householdId: helpers.testHouseholdOf(member.id) },
      ])
    );
  });

  it("tells the readers of the household's recipes under the policy at publish, naming no entry", async () => {
    await serverConfig.setConfig(
      "recipe_permission_policy",
      { view: "household", edit: "household", delete: "household" },
      null,
      false
    );

    const mine = await as(member);
    const { entry } = await mine.add({ kind: "tag", name: "Soja" });

    await mine.rename({ kind: "tag", id: entry.id, version: 1, name: "Soy" });
    expect(
      realtime.published.map(({ event, payload, target }) => [event, payload, target])
    ).toEqual(
      Array(2).fill([
        "changed",
        { kinds: ["tag"] },
        { viewPolicy: "household", householdId: helpers.testHouseholdOf(member.id) },
      ])
    );
  });

  it("tells the households its shares reach, with no content, when a renamed entry is on recipes", async () => {
    const shares = await import("../mocks/household-shares");
    const { households: householdEvents } = await import("../mocks/realtime/households");
    const receiver = crypto.randomUUID();

    await serverConfig.setConfig(
      "recipe_permission_policy",
      { view: "household", edit: "household", delete: "household" },
      null,
      false
    );
    shares.sharedTo.push(receiver);
    householdEvents.reset();

    const mine = await as(member);
    const { entry: unused } = await mine.add({ kind: "tag", name: "Unused" });
    const { entry: soja } = await mine.add({ kind: "tag", name: "Soja" });
    const { entry: soy } = await mine.add({ kind: "tag", name: "Soy" });
    const recipe = await helpers.createTestRecipe(member.id, { name: "Soup" });
    const { replaceRecipeEntryIdsTx } = await import("@norish/db/repositories/list-entries");

    await helpers
      .getTestDb()
      .transaction((tx) => replaceRecipeEntryIdsTx(tx, "tag", recipe.id, [soja.id]));
    await mine.rename({ kind: "tag", id: unused.id, version: 1, name: "Still unused" });
    expect(householdEvents.published).toEqual([]);

    await mine.rename({ kind: "tag", id: soja.id, version: 1, name: "Soja saus" });
    await mine.merge({
      kind: "tag",
      source: { id: soy.id, version: 1 },
      target: { id: soja.id, version: 2 },
    });
    expect(
      householdEvents.published.map(({ event, payload, target }) => [event, payload, target])
    ).toEqual(
      Array(2).fill(["sharedViewChanged", { householdId: receiver }, { householdId: receiver }])
    );
    shares.resetHouseholdSharesMocks();
  });

  it("tells the households its shares reach, with no content, when a deleted entry was on recipes", async () => {
    const shares = await import("../mocks/household-shares");
    const { households: householdEvents } = await import("../mocks/realtime/households");
    const receiver = crypto.randomUUID();

    await serverConfig.setConfig(
      "recipe_permission_policy",
      { view: "household", edit: "household", delete: "household" },
      null,
      false
    );
    shares.sharedTo.push(receiver);
    householdEvents.reset();

    const mine = await as(member);
    const { entry: unused } = await mine.add({ kind: "tag", name: "Gone unused" });
    const { entry: spicy } = await mine.add({ kind: "tag", name: "Spicy" });
    const recipe = await helpers.createTestRecipe(member.id, { name: "Curry" });
    const { replaceRecipeEntryIdsTx } = await import("@norish/db/repositories/list-entries");

    await helpers
      .getTestDb()
      .transaction((tx) => replaceRecipeEntryIdsTx(tx, "tag", recipe.id, [spicy.id]));
    await mine.delete({ kind: "tag", id: unused.id, version: 1 });
    expect(householdEvents.published).toEqual([]);

    await mine.delete({ kind: "tag", id: spicy.id, version: 1 });
    expect(
      householdEvents.published.map(({ event, payload, target }) => [event, payload, target])
    ).toEqual([["sharedViewChanged", { householdId: receiver }, { householdId: receiver }]]);
    shares.resetHouseholdSharesMocks();
  });

  it("takes a name under the bound its recipes take it", async () => {
    const mine = await as(member);
    const { entry } = await mine.add({ kind: "category", name: "Brunch" });

    await expect(mine.add({ kind: "category", name: "x".repeat(41) })).rejects.toThrow();
    await expect(
      mine.rename({ kind: "category", id: entry.id, version: 1, name: "x".repeat(41) })
    ).rejects.toThrow();
    await expect(mine.add({ kind: "cuisine", name: "x".repeat(81) })).rejects.toThrow();
    expect(
      await mine.rename({ kind: "category", id: entry.id, version: 1, name: ` ${"y".repeat(40)} ` })
    ).toMatchObject({ entry: { name: "y".repeat(40) } });
  });

  it("never offers or changes another household's entries", async () => {
    const { entry } = await (await as(member)).add({ kind: "cuisine", name: "Grandma's" });
    const stranger = await as(admin);

    expect((await stranger.list({ kind: "cuisine" })).map((e) => e.name)).not.toContain(
      "Grandma's"
    );
    await expect(
      stranger.rename({ kind: "cuisine", id: entry.id, version: 1, name: "Mine" })
    ).rejects.toThrow("Not found");
    await expect(stranger.delete({ kind: "cuisine", id: entry.id, version: 1 })).rejects.toThrow(
      "Not found"
    );
  });

  it("leaves the instance's Cuisines to an admin and the built-in Categories to nobody", async () => {
    const mine = await as(member);
    const theirs = await as(admin);
    const italian = (await mine.list({ kind: "cuisine" })).find((e) => e.name === "Italian")!;
    const dinner = (await theirs.list({ kind: "category" })).find((e) => e.name === "Dinner")!;

    expect([italian.instance, italian.editable, dinner.editable]).toEqual([true, false, false]);
    await expect(
      mine.rename({ kind: "cuisine", id: italian.id, version: italian.version, name: "Italia" })
    ).rejects.toThrow("This entry cannot be changed");
    await expect(mine.add({ kind: "cuisine", name: "Basque", instance: true })).rejects.toThrow(
      "Only an administrator adds these"
    );
    await expect(
      theirs.delete({ kind: "category", id: dinner.id, version: dinner.version })
    ).rejects.toThrow("This entry cannot be changed");
    await expect(theirs.add({ kind: "category", name: "Brunch", instance: true })).rejects.toThrow(
      "Only an administrator adds these"
    );

    const { entry: basque } = await theirs.add({ kind: "cuisine", name: "Basque", instance: true });

    expect(basque.instance).toBe(true);
    expect((await mine.list({ kind: "cuisine" })).find((e) => e.id === basque.id)).toMatchObject({
      editable: false,
    });
    expect(
      await theirs.rename({ kind: "cuisine", id: basque.id, version: 1, name: "Basque Country" })
    ).toMatchObject({ entry: { name: "Basque Country", editable: true } });
  });

  it("tells each household whose Cuisine an admin's instance entry took over", async () => {
    const stranger = asStranger(await helpers.createTestUser());
    const mine = await as(member);
    const theirs = await as(stranger);

    const { entry: ours } = await mine.add({ kind: "cuisine", name: "Moravian" });
    const { entry: strangers } = await theirs.add({ kind: "cuisine", name: "moravian!" });

    realtime.reset();
    const { entry } = await (
      await as(admin)
    ).add({ kind: "cuisine", name: "Moravian", instance: true });

    expect(entry.instance).toBe(true);
    // Each on its own household's channel once, never a broadcast per household.
    const { buildChannel } = await import("@norish/shared-server/realtime/channel");

    expect(realtime.published.map(({ event, channel }) => [event, channel]).sort()).toEqual(
      [member.id, stranger.id]
        .map((id) => [
          "changed",
          buildChannel({
            namespace: "lists",
            scope: "household",
            id: helpers.testHouseholdOf(id),
            event: "changed",
          }),
        ])
        .sort()
    );
    for (const gone of [ours, strangers]) {
      expect((await mine.list({ kind: "cuisine" })).some((e) => e.id === gone.id)).toBe(false);
    }
    expect((await theirs.list({ kind: "cuisine" })).filter((e) => e.name === "Moravian")).toEqual([
      expect.objectContaining({ id: entry.id, instance: true }),
    ]);
  });

  it("tells an admin how many recipes in every household carry an instance Cuisine, and nobody else", async () => {
    const mine = await as(member);
    const theirs = await as(admin);
    const italian = (await mine.list({ kind: "cuisine" })).find((e) => e.name === "Italian")!;
    const own = await helpers.createTestRecipe(member.id, { name: "Soup" });
    const other = await helpers.createTestRecipe(admin.id, { name: "Pasta" });

    const { replaceRecipeEntryIdsTx } = await import("@norish/db/repositories/list-entries");
    const db = helpers.getTestDb();

    for (const recipe of [own, other]) {
      await db.transaction((tx) => replaceRecipeEntryIdsTx(tx, "cuisine", recipe.id, [italian.id]));
    }

    expect(await theirs.usage({ kind: "cuisine", id: italian.id })).toEqual({ recipeCount: 2 });
    expect((await mine.list({ kind: "cuisine" })).find((e) => e.id === italian.id)).toMatchObject({
      recipeCount: 1,
    });
    await expect(mine.usage({ kind: "cuisine", id: italian.id })).rejects.toThrow(
      "Server admin access required"
    );

    const { entry: soup } = await mine.add({ kind: "tag", name: "soup" });

    await expect(theirs.usage({ kind: "tag", id: soup.id })).rejects.toThrow(
      "This entry cannot be changed"
    );
  });

  it("lists the household's recipes carrying an entry, and answers not found for another household's", async () => {
    const mine = await as(member);
    const theirs = await as(admin);
    const recipe = await helpers.createTestRecipe(member.id, { name: "Soup" });
    const { entry: soja } = await mine.add({ kind: "tag", name: "soja" });
    const italian = (await mine.list({ kind: "cuisine" })).find((e) => e.name === "Italian")!;
    const { replaceRecipeEntryIdsTx } = await import("@norish/db/repositories/list-entries");
    const db = helpers.getTestDb();

    await db.transaction(async (tx) => {
      await replaceRecipeEntryIdsTx(tx, "tag", recipe.id, [soja.id]);
      await replaceRecipeEntryIdsTx(tx, "cuisine", recipe.id, [italian.id]);
    });

    expect(await mine.uses({ kind: "tag", id: soja.id })).toEqual({
      recipes: [{ id: recipe.id, name: "Soup" }],
      nextCursor: null,
    });
    expect(await mine.uses({ kind: "cuisine", id: italian.id })).toEqual({
      recipes: [{ id: recipe.id, name: "Soup" }],
      nextCursor: null,
    });
    expect(await theirs.uses({ kind: "cuisine", id: italian.id })).toEqual({
      recipes: [],
      nextCursor: null,
    });
    await expect(theirs.uses({ kind: "tag", id: soja.id })).rejects.toThrow("Not found");
  });

  it("reads and adds to an editable recipe's household list, and only then", async () => {
    const recipe = await helpers.createTestRecipe(member.id, { name: "Soup" });
    const stranger = await as(admin);

    await (await as(member)).add({ kind: "tag", name: "soja" });
    await expect(stranger.list({ kind: "tag", recipeId: recipe.id })).rejects.toThrow(
      "You do not have permission"
    );

    await serverConfig.setConfig(
      "recipe_permission_policy",
      { view: "everyone", edit: "everyone", delete: "household" },
      null,
      false
    );

    expect(await stranger.list({ kind: "tag", recipeId: recipe.id })).toEqual([
      expect.objectContaining({ name: "soja", editable: false }),
    ]);

    const { entry } = await stranger.add({ kind: "tag", name: "Smoky", recipeId: recipe.id });

    expect(entry.editable).toBe(false);
    expect((await (await as(member)).list({ kind: "tag" })).map((e) => e.name)).toEqual([
      "Smoky",
      "soja",
    ]);
    expect(await stranger.list({ kind: "tag" })).toEqual([]);
  });
});
