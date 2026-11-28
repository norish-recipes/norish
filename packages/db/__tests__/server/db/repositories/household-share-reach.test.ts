// @vitest-environment node
/** A live recipe Household Share widens the view condition, never edit or delete reach, and
 * carries only what the sharing household owns (ADR-0045). */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import type { RecipeListContext } from "@norish/db/repositories/recipes";
import { ServerConfigKeys } from "@norish/config/zod/server-config";
import {
  addRecipeToCookbook,
  createCookbook,
  listCookbookTitlesByRecipeIds,
} from "@norish/db/repositories/cookbooks";
import { setFavorite } from "@norish/db/repositories/favorites";
import { getHouseholdsSharedTo } from "@norish/db/repositories/household-shares";
import { listLibrary } from "@norish/db/repositories/library";
import { rateRecipe } from "@norish/db/repositories/ratings";
import {
  buildPolicyCondition,
  getRandomRecipeCandidates,
  listRecipes,
  listUsableRecipeIds,
  recipeSharers,
  searchRecipesByName,
  usableRecipeIdsOf,
  withSharers,
} from "@norish/db/repositories/recipes";
import { setConfig } from "@norish/db/repositories/server-config";
import {
  findCookbookCopy,
  findSavedRecipe,
  HOUSEHOLD_SHARE,
} from "@norish/db/repositories/share-link-copies";
import { householdShares, recipes, shareLinkCopies } from "@norish/db/schema";

import {
  createTestRecipe,
  createTestUser,
  getTestDb,
  testHouseholdOf,
} from "../../../helpers/db-test-helpers";
import { RepositoryTestBase } from "../../../helpers/repository-test-base";

const viewer = (userId: string): RecipeListContext => ({
  userId,
  householdId: testHouseholdOf(userId),
});

async function setView(view: "everyone" | "household") {
  await setConfig(
    ServerConfigKeys.RECIPE_PERMISSION_POLICY,
    { view, edit: "household", delete: "household" },
    null,
    false
  );
}

/** A share of `from`'s household's recipes to `to`'s, accepted now. */
async function share(
  from: string,
  to: string,
  values: Partial<typeof householdShares.$inferInsert> = {}
) {
  await getTestDb()
    .insert(householdShares)
    .values({
      sharingHouseholdId: testHouseholdOf(from),
      receivingHouseholdId: testHouseholdOf(to),
      recipes: true,
      mealPlan: false,
      expiryPolicy: "forever",
      inviteTokenHash: crypto.randomUUID(),
      inviteExpiresAt: new Date(),
      acceptedAt: new Date(),
      ...values,
    });
}

describe("recipe Household Shares and the view condition", () => {
  const testBase = new RepositoryTestBase("test_household_share_reach");
  let smith: string;
  let jones: string;
  let third: string;
  let stew: string;
  let soup: string;
  let pie: string;
  let smithsCookbook: string;

  const libraryOf = async (
    reader: string,
    params: Parameters<typeof listLibrary>[1] = {
      limit: 50,
    }
  ) =>
    (await listLibrary(viewer(reader), params)).items
      .map((item) => (item.kind === "recipe" ? item.recipe.id : item.cookbook.id))
      .filter((id) => [stew, soup, pie, smithsCookbook].includes(id))
      .sort();

  const readable = async (reader: string, action: "view" | "edit" | "delete" | "use") => {
    const rows = await getTestDb()
      .select({ id: recipes.id })
      .from(recipes)
      .where(await buildPolicyCondition(viewer(reader), recipes.householdId, action));

    return rows
      .map((row) => row.id)
      .filter((id) => [stew, soup, pie].includes(id))
      .sort();
  };

  beforeAll(async () => {
    await testBase.setup();
  });

  beforeEach(async () => {
    const [user] = await testBase.beforeEachTest();

    // The Smiths share with the Joneses; a third household shares with the Smiths.
    smith = user.id;
    jones = (await createTestUser({ name: "Jones" })).id;
    third = (await createTestUser({ name: "Third" })).id;
    stew = (await createTestRecipe(smith, { name: "Stew" })).id;
    soup = (await createTestRecipe(jones, { name: "Soup" })).id;
    pie = (await createTestRecipe(third, { name: "Pie" })).id;
    smithsCookbook = (await createCookbook({ userId: smith, title: "Smiths'" })).id;
    await addRecipeToCookbook(smithsCookbook, stew);
    await setView("household");
  });

  afterAll(async () => {
    await testBase.teardown();
  });

  it("shows another household nothing without a share", async () => {
    expect(await libraryOf(jones)).toEqual([soup]);
    expect(await recipeSharers(testHouseholdOf(jones))).toEqual([]);
  });

  it("shows the sharing household's recipes and cookbooks while the share is live", async () => {
    await share(smith, jones);

    expect(await libraryOf(jones)).toEqual([soup, stew, smithsCookbook].sort());
    expect(await readable(jones, "view")).toEqual([soup, stew].sort());
    expect((await recipeSharers(testHouseholdOf(jones))).map((s) => s.id)).toEqual([
      testHouseholdOf(smith),
    ]);
    expect(await getHouseholdsSharedTo(testHouseholdOf(smith), "recipes")).toEqual([
      testHouseholdOf(jones),
    ]);
  });

  it("builds every view condition of a request from the shares read once for it", async () => {
    await share(smith, jones);
    const reader = await withSharers(viewer(jones));

    await getTestDb().delete(householdShares);
    const rows = await getTestDb()
      .select({ id: recipes.id })
      .from(recipes)
      .where(await buildPolicyCondition(reader, recipes.householdId, "view"));

    expect(rows.map((row) => row.id).filter((id) => id === stew)).toEqual([stew]);
  });

  it("never widens edit, delete or use", async () => {
    await share(smith, jones);

    expect(await readable(jones, "edit")).toEqual([soup]);
    expect(await readable(jones, "delete")).toEqual([soup]);
    expect(await readable(jones, "use")).toEqual([soup]);
  });

  it("shows nothing once the share expired or ended, or opens only the meal plan", async () => {
    await share(smith, jones, { expiresAt: new Date(Date.now() - 1000) });
    expect(await libraryOf(jones)).toEqual([soup]);

    await getTestDb().delete(householdShares);
    await share(smith, jones, { endedAt: new Date() });
    expect(await libraryOf(jones)).toEqual([soup]);

    await getTestDb().delete(householdShares);
    await share(smith, jones, { recipes: false, mealPlan: true });
    expect(await libraryOf(jones)).toEqual([soup]);
  });

  it("never passes on what is shared with the sharing household", async () => {
    await share(third, smith);
    await share(smith, jones);

    expect(await libraryOf(smith)).toEqual([stew, pie, smithsCookbook].sort());
    expect(await libraryOf(jones)).toEqual([soup, stew, smithsCookbook].sort());
  });

  it("adds nothing under the Everyone policy, where every recipe shows already", async () => {
    await share(smith, jones);
    await setView("everyone");

    expect(await recipeSharers(testHouseholdOf(jones))).toEqual([]);
    expect(await readable(jones, "edit")).toEqual([soup]);
  });

  it("narrows by household with From, and keeps favourites and ratings to the reader's own", async () => {
    await share(smith, jones);

    expect(await libraryOf(jones, { limit: 50, from: [testHouseholdOf(smith)] })).toEqual(
      [stew, smithsCookbook].sort()
    );
    expect(await libraryOf(jones, { limit: 50, from: [testHouseholdOf(jones)] })).toEqual([soup]);

    // A favourite left from a time the reader could favourite it, before the policy narrowed.
    await setView("everyone");
    await setFavorite(jones, stew, true);
    await setView("household");
    expect(await libraryOf(jones, { limit: 50, favoritesOnly: true })).toEqual([]);
  });

  it("shows a shared recipe without the sharing household's ratings, so no rating filter keeps it", async () => {
    await rateRecipe(smith, stew, 5);
    await share(smith, jones);

    const card = async (reader: string) =>
      (await listLibrary(viewer(reader), { limit: 50 })).items.flatMap((item) =>
        item.kind === "recipe" && item.recipe.id === stew ? [item.recipe] : []
      )[0];

    expect(await card(smith)).toMatchObject({ averageRating: 5, ratingCount: 1 });
    expect(await card(jones)).toMatchObject({ averageRating: null, ratingCount: 0 });

    const inCookbook = (reader: string, minRating?: number) =>
      listRecipes(
        viewer(reader),
        50,
        0,
        undefined,
        undefined,
        undefined,
        "OR",
        "dateDesc",
        minRating,
        undefined,
        undefined,
        { cookbookId: smithsCookbook }
      );

    expect((await inCookbook(jones)).recipes[0]).toMatchObject({ averageRating: null });
    expect((await inCookbook(smith, 4)).recipes.map((r) => r.id)).toEqual([stew]);
    expect((await inCookbook(jones, 4)).recipes).toEqual([]);
  });

  it("filters by rating before paging, so newer shared recipes leave no page short", async () => {
    await rateRecipe(jones, soup, 5);
    await share(smith, jones);
    for (const name of ["Newer", "Newest"]) {
      await createTestRecipe(smith, { name, createdAt: new Date(Date.now() + 60_000) });
    }

    const firstPage = await listRecipes(
      viewer(jones),
      1,
      0,
      undefined,
      undefined,
      undefined,
      "OR",
      "dateDesc",
      4
    );

    expect(firstPage.recipes.map((r) => r.id)).toEqual([soup]);
    expect(firstPage.total).toBe(1);
  });

  it("keeps a favourite left on a recipe that is now only shared out of the cookbook's favourites", async () => {
    await setView("everyone");
    await setFavorite(jones, stew, true);
    await setView("household");
    await share(smith, jones);

    const favourites = await listRecipes(
      viewer(jones),
      50,
      0,
      undefined,
      undefined,
      undefined,
      "OR",
      "dateDesc",
      undefined,
      undefined,
      undefined,
      { cookbookId: smithsCookbook, favoritesOnly: true }
    );

    expect(favourites.recipes).toEqual([]);
  });

  it("offers a random recipe, and exports, only what the reader may use", async () => {
    await share(smith, jones);
    await addRecipeToCookbook(smithsCookbook, soup);

    expect((await getRandomRecipeCandidates(viewer(jones))).map((r) => r.id)).toEqual([soup]);
    expect(await listUsableRecipeIds(viewer(jones))).toEqual([soup]);
    expect(await listCookbookTitlesByRecipeIds(viewer(jones), [soup, stew])).toEqual(new Map());
  });

  it("offers the editor's recipe links only the recipes the reader may use", async () => {
    await share(smith, jones);
    const names = async (query: string) =>
      (await searchRecipesByName(viewer(jones), query)).map((r) => r.id);

    expect(await names("Stew")).toEqual([]);
    expect(await names("Soup")).toEqual([soup]);
    expect(await usableRecipeIdsOf(testHouseholdOf(jones), [stew, soup, pie])).toEqual(
      new Set([soup])
    );
  });

  it("lists a picker only the recipes the reader may use", async () => {
    await share(smith, jones);
    const list = (usable: boolean) =>
      listRecipes(
        viewer(jones),
        50,
        0,
        undefined,
        undefined,
        undefined,
        "OR",
        "dateDesc",
        undefined,
        undefined,
        undefined,
        { usable }
      );

    const ids = async (usable: boolean) =>
      (await list(usable)).recipes
        .map((r) => r.id)
        .filter((id) => [stew, soup, pie].includes(id))
        .sort();

    expect(await ids(false)).toEqual([soup, stew].sort());
    expect(await ids(true)).toEqual([soup]);
  });

  it("knows a copy saved from the share by the recipe or cookbook it came from", async () => {
    const copy = (await createTestRecipe(jones, { name: "Stew" })).id;
    const book = (await createCookbook({ userId: jones, title: "Smiths'" })).id;
    const ours = testHouseholdOf(jones);

    expect(await findSavedRecipe(ours, { source: HOUSEHOLD_SHARE, recipeId: stew })).toBeNull();
    await getTestDb()
      .insert(shareLinkCopies)
      .values([
        { shareLinkId: null, sourceRecipeId: stew, recipeId: copy },
        { shareLinkId: null, sourceCookbookId: smithsCookbook, cookbookId: book },
      ]);

    expect(await findSavedRecipe(ours, { source: HOUSEHOLD_SHARE, recipeId: stew })).toBe(copy);
    expect(
      await findCookbookCopy(ours, { source: HOUSEHOLD_SHARE, cookbookId: smithsCookbook })
    ).toBe(book);
    // Another household holds no copy of it.
    expect(
      await findSavedRecipe(testHouseholdOf(third), { source: HOUSEHOLD_SHARE, recipeId: stew })
    ).toBeNull();
  });
});
