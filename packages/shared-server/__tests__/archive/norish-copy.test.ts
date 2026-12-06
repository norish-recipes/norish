// @vitest-environment node
import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { getRecipeFull } from "@norish/db";
import {
  createTestRecipe,
  createTestUser,
  getTestDb,
  testHouseholdOf,
} from "@norish/db/__tests__/helpers/db-test-helpers";
import { RepositoryTestBase } from "@norish/db/__tests__/helpers/repository-test-base";
import {
  addRecipesToCookbook,
  createCookbook,
  getCookbookRow,
  removeRecipeFromCookbook,
} from "@norish/db/repositories/cookbooks";
import { cuisinesForNames } from "@norish/db/repositories/cuisines";
import { createShareLink, deleteShareLink } from "@norish/db/repositories/share-links";
import { recipeCuisines, recipes as recipesTable } from "@norish/db/schema";

vi.mock("@norish/shared-server/media/storage", () => ({
  saveImageBytes: vi.fn(),
  saveStepImageBytes: vi.fn(),
  saveVideoBytes: vi.fn(),
  saveCookbookImageBytes: vi.fn(),
  sweepCookbookImages: vi.fn(),
  deleteRecipeImagesDir: vi.fn(),
}));

vi.mock("@norish/shared-server/recipes/imported-recipe", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("@norish/shared-server/recipes/imported-recipe")>();

  return { createImportedRecipe: vi.fn(actual.createImportedRecipe) };
});

const viaLink = (shareLinkId: string) => ({ via: "shareLink" as const, shareLinkId });
const HOUSEHOLD_SHARE = { via: "householdShare" as const };
const { createImportedRecipe } = await import("@norish/shared-server/recipes/imported-recipe");
const { deleteRecipeImagesDir } = await import("@norish/shared-server/media/storage");
const { copyCookbookToHousehold, copyRecipesToHousehold } =
  await import("@norish/shared-server/archive/norish-copy");

/** Saving from a Share Link writes the reader's household's own copy, never a second one. */
describe("copying a shared recipe into a household", () => {
  const testBase = new RepositoryTestBase("test_norish_copy");

  let sharerId: string;
  let reader: { userId: string; householdId: string };

  beforeAll(async () => {
    await testBase.setup();
  });

  beforeEach(async () => {
    const [user] = await testBase.beforeEachTest();

    sharerId = user.id;
    const readerId = (await createTestUser()).id;

    reader = { userId: readerId, householdId: testHouseholdOf(readerId) };
  });

  afterAll(async () => {
    await testBase.teardown();
  });

  async function linkTo(target: { kind: "recipe" | "cookbook"; id: string }) {
    return (await createShareLink(sharerId, { target })).id;
  }

  async function cookbookMembers(cookbookId: string) {
    return (
      await getTestDb().query.cookbookRecipes.findMany({
        where: (row, { eq }) => eq(row.cookbookId, cookbookId),
      })
    )
      .map((row) => row.recipeId)
      .sort();
  }

  async function cookbookCount(householdId: string) {
    return (await getTestDb().query.cookbooks.findMany({ columns: { householdId: true } })).filter(
      (row) => row.householdId === householdId
    ).length;
  }

  async function recipeCount(householdId: string) {
    return (await getTestDb().query.recipes.findMany({ columns: { householdId: true } })).filter(
      (row) => row.householdId === householdId
    ).length;
  }

  it("writes a copy owned by the reader, and reuses it when the same link is saved again", async () => {
    const source = await createTestRecipe(sharerId, { name: "Shakshuka", url: null });
    const shareLinkId = await linkTo({ kind: "recipe", id: source.id });
    const savedFrom = { source: viaLink(shareLinkId), recipeId: source.id };

    const [first] = await copyRecipesToHousehold(reader, [{ recipeId: source.id, savedFrom }]);
    const copy = await getRecipeFull(first!.recipeId);

    expect(first!.inserted?.status).toBe("inserted");
    expect(copy).toMatchObject({ name: "Shakshuka", userId: reader.userId });
    expect(copy!.householdId).toBe(reader.householdId);

    const [again] = await copyRecipesToHousehold(reader, [{ recipeId: source.id, savedFrom }]);

    expect(again).toEqual({ sourceId: source.id, recipeId: first!.recipeId });
    expect(await recipeCount(reader.householdId)).toBe(1);
  });

  it("finds one recipe copy however it was saved, either way round", async () => {
    const viaShareFirst = await createTestRecipe(sharerId, { name: "Tagine", url: null });
    const viaLinkFirst = await createTestRecipe(sharerId, { name: "Paella", url: null });
    const copyOf = async (recipeId: string, source: Parameters<typeof viaLink>[0] | null) =>
      (
        await copyRecipesToHousehold(reader, [
          {
            recipeId,
            savedFrom: { source: source ? viaLink(source) : HOUSEHOLD_SHARE, recipeId },
          },
        ])
      )[0]!.recipeId;

    const shared = await copyOf(viaShareFirst.id, null);

    expect(
      await copyOf(viaShareFirst.id, await linkTo({ kind: "recipe", id: viaShareFirst.id }))
    ).toBe(shared);
    const linked = await copyOf(
      viaLinkFirst.id,
      await linkTo({ kind: "recipe", id: viaLinkFirst.id })
    );

    expect(await copyOf(viaLinkFirst.id, null)).toBe(linked);
    expect(await recipeCount(reader.householdId)).toBe(2);
  });

  it("still finds a recipe copy once the link it was saved through is deleted", async () => {
    const source = await createTestRecipe(sharerId, { name: "Gumbo", url: null });
    const link = await createShareLink(sharerId, { target: { kind: "recipe", id: source.id } });
    const [first] = await copyRecipesToHousehold(reader, [
      { recipeId: source.id, savedFrom: { source: viaLink(link.id), recipeId: source.id } },
    ]);

    expect((await deleteShareLink(link.id, link.version)).applied).toBe(true);
    const relinked = await linkTo({ kind: "recipe", id: source.id });
    const [again] = await copyRecipesToHousehold(reader, [
      { recipeId: source.id, savedFrom: { source: viaLink(relinked), recipeId: source.id } },
    ]);

    expect(again!.recipeId).toBe(first!.recipeId);
    expect(await recipeCount(reader.householdId)).toBe(1);
  });

  it("finds one cookbook copy however it was saved, and once its link is deleted", async () => {
    const recipe = await createTestRecipe(sharerId, { name: "Borscht", url: null });
    const cookbook = await createCookbook({ userId: sharerId, title: "Beets" });

    await addRecipesToCookbook(cookbook.id, [recipe.id]);
    const link = await createShareLink(sharerId, { target: { kind: "cookbook", id: cookbook.id } });
    const save = (source: Parameters<typeof copyCookbookToHousehold>[2]) =>
      copyCookbookToHousehold(reader, { ...cookbook, image: null }, source, [recipe.id]);

    const shared = await save(HOUSEHOLD_SHARE);

    expect(await save(viaLink(link.id))).toMatchObject({
      cookbookId: shared.cookbookId,
      created: false,
    });
    expect((await deleteShareLink(link.id, link.version)).applied).toBe(true);
    expect(await save(viaLink(await linkTo({ kind: "cookbook", id: cookbook.id })))).toMatchObject({
      cookbookId: shared.cookbookId,
      created: false,
    });
    expect(await save(HOUSEHOLD_SHARE)).toMatchObject({ cookbookId: shared.cookbookId });
    expect(await cookbookCount(reader.householdId)).toBe(1);
  });

  it("finds a cookbook copy saved through a link from the Household Share", async () => {
    const recipe = await createTestRecipe(sharerId, { name: "Kimchi", url: null });
    const cookbook = await createCookbook({ userId: sharerId, title: "Ferments" });

    await addRecipesToCookbook(cookbook.id, [recipe.id]);
    const linked = await copyCookbookToHousehold(
      reader,
      { ...cookbook, image: null },
      viaLink(await linkTo({ kind: "cookbook", id: cookbook.id })),
      [recipe.id]
    );

    expect(
      await copyCookbookToHousehold(reader, { ...cookbook, image: null }, HOUSEHOLD_SHARE, [
        recipe.id,
      ])
    ).toMatchObject({ cookbookId: linked.cookbookId, created: false });
    expect(await cookbookCount(reader.householdId)).toBe(1);
  });

  it("reuses the household's recipe with the same URL", async () => {
    const source = await createTestRecipe(sharerId, { url: "https://a.example/curry" });
    const own = await createTestRecipe(reader.userId, { url: "https://a.example/curry" });
    const shareLinkId = await linkTo({ kind: "recipe", id: source.id });

    const [copy] = await copyRecipesToHousehold(reader, [
      { recipeId: source.id, savedFrom: { source: viaLink(shareLinkId), recipeId: source.id } },
    ]);

    expect(copy).toEqual({ sourceId: source.id, recipeId: own.id });
    expect(await recipeCount(reader.householdId)).toBe(1);
  });

  it("ends two saves of one link at once with one copy", async () => {
    const source = await createTestRecipe(sharerId, { name: "Dal", url: null });
    const shareLinkId = await linkTo({ kind: "recipe", id: source.id });
    const sources = [
      { recipeId: source.id, savedFrom: { source: viaLink(shareLinkId), recipeId: source.id } },
    ];

    const [[a], [b]] = await Promise.all([
      copyRecipesToHousehold(reader, sources),
      copyRecipesToHousehold(reader, sources),
    ]);

    expect(a!.recipeId).toBe(b!.recipeId);
    expect(await recipeCount(reader.householdId)).toBe(1);
  });

  it("copies a cookbook, reusing a recipe the household already has, and the cookbook again", async () => {
    const known = await createTestRecipe(sharerId, { url: "https://a.example/known" });
    const fresh = await createTestRecipe(sharerId, { name: "Ribollita", url: null });
    const own = await createTestRecipe(reader.userId, { url: "https://a.example/known" });
    const cookbook = await createCookbook({ userId: sharerId, title: "Winter" });

    await addRecipesToCookbook(cookbook.id, [known.id, fresh.id]);
    const shareLinkId = await linkTo({ kind: "cookbook", id: cookbook.id });
    const save = () =>
      copyCookbookToHousehold(reader, { ...cookbook, image: null }, viaLink(shareLinkId), [
        known.id,
        fresh.id,
      ]);

    const first = await save();
    const copied = await getCookbookRow(first.cookbookId);
    const members = (
      await getTestDb().query.cookbookRecipes.findMany({
        where: (row, { eq }) => eq(row.cookbookId, first.cookbookId),
      })
    ).map((row) => row.recipeId);
    const freshCopy = first.recipes.find((recipe) => recipe.sourceId === fresh.id)!;

    expect(first.created).toBe(true);
    expect(copied).toMatchObject({ title: "Winter", householdId: reader.householdId });
    expect(members.sort()).toEqual([own.id, freshCopy.recipeId].sort());
    expect(await recipeCount(reader.householdId)).toBe(2);

    const again = await save();

    expect(again).toMatchObject({ cookbookId: first.cookbookId, created: false });
    expect(await recipeCount(reader.householdId)).toBe(2);
  });

  it("leaves no cookbook copy when filing its recipes fails, and a second save completes it", async () => {
    const recipe = await createTestRecipe(sharerId, { name: "Minestrone", url: null });
    const cookbook = await createCookbook({ userId: sharerId, title: "Soups" });

    await addRecipesToCookbook(cookbook.id, [recipe.id]);
    const shareLinkId = await linkTo({ kind: "cookbook", id: cookbook.id });
    const save = () =>
      copyCookbookToHousehold(reader, { ...cookbook, image: null }, viaLink(shareLinkId), [
        recipe.id,
      ]);

    // A recipe that is not there cannot be filed: the membership insert fails.
    vi.mocked(createImportedRecipe).mockResolvedValueOnce({
      status: "existing",
      recipeId: randomUUID(),
    });
    await expect(save()).rejects.toThrow();
    expect(await cookbookCount(reader.householdId)).toBe(0);

    const second = await save();

    expect(second.created).toBe(true);
    expect(await cookbookMembers(second.cookbookId)).toEqual([second.recipes[0]!.recipeId]);
  });

  it("leaves a held cookbook copy untouched when its link is saved again", async () => {
    const kept = await createTestRecipe(sharerId, { name: "Pho", url: null });
    const removed = await createTestRecipe(sharerId, { name: "Ramen", url: null });
    const later = await createTestRecipe(sharerId, { name: "Laksa", url: null });
    const cookbook = await createCookbook({ userId: sharerId, title: "Noodles" });

    await addRecipesToCookbook(cookbook.id, [kept.id, removed.id]);
    const shareLinkId = await linkTo({ kind: "cookbook", id: cookbook.id });
    const save = (ids: string[]) =>
      copyCookbookToHousehold(reader, { ...cookbook, image: null }, viaLink(shareLinkId), ids);

    const before = await save([kept.id, removed.id]);
    const keptCopy = before.recipes.find((recipe) => recipe.sourceId === kept.id)!;
    const removedCopy = before.recipes.find((recipe) => recipe.sourceId === removed.id)!;

    await removeRecipeFromCookbook(before.cookbookId, removedCopy.recipeId);
    const after = await save([kept.id, removed.id, later.id]);

    expect(after).toEqual({ cookbookId: before.cookbookId, created: false, recipes: [] });
    expect(await cookbookMembers(before.cookbookId)).toEqual([keptCopy.recipeId]);
    expect(await recipeCount(reader.householdId)).toBe(2);
  });

  it("removes the media a copy wrote when its write fails", async () => {
    const source = await createTestRecipe(sharerId, { name: "Pilaf", url: null });
    const shareLinkId = await linkTo({ kind: "recipe", id: source.id });

    vi.mocked(createImportedRecipe).mockRejectedValueOnce(new Error("write failed"));
    await expect(
      copyRecipesToHousehold(reader, [
        { recipeId: source.id, savedFrom: { source: viaLink(shareLinkId), recipeId: source.id } },
      ])
    ).rejects.toThrow("write failed");

    const mintedId = vi.mocked(createImportedRecipe).mock.lastCall![0];

    expect(deleteRecipeImagesDir).toHaveBeenCalledWith(mintedId);
    expect(await recipeCount(reader.householdId)).toBe(0);
  });

  it("keeps the media of a copy that committed before a later step threw", async () => {
    const source = await createTestRecipe(sharerId, { name: "Biryani", url: null });
    const shareLinkId = await linkTo({ kind: "recipe", id: source.id });
    const { createImportedRecipe: actual } = await vi.importActual<
      typeof import("@norish/shared-server/recipes/imported-recipe")
    >("@norish/shared-server/recipes/imported-recipe");

    vi.mocked(deleteRecipeImagesDir).mockClear();
    vi.mocked(createImportedRecipe).mockImplementationOnce(async (...args) => {
      await actual(...args);
      throw new Error("announce failed");
    });
    await expect(
      copyRecipesToHousehold(reader, [
        { recipeId: source.id, savedFrom: { source: viaLink(shareLinkId), recipeId: source.id } },
      ])
    ).rejects.toThrow("announce failed");

    expect(await recipeCount(reader.householdId)).toBe(1);
    expect(deleteRecipeImagesDir).not.toHaveBeenCalled();
  });

  it("carries the recipe's Cuisines, origin, provenance note and extra nutrients", async () => {
    const source = await createTestRecipe(sharerId, { name: "Tagine", url: null });
    const [moroccan] = await cuisinesForNames(testHouseholdOf(sharerId), ["Moroccan"], {
      create: false,
    });
    const [fassi] = await cuisinesForNames(testHouseholdOf(sharerId), ["Fassi"], { create: true });

    await getTestDb()
      .update(recipesTable)
      .set({
        notes: "Shown on the page",
        originCountry: "MA",
        originCountryName: "Morocco",
        originRegion: "Fez",
        provenanceNote: "Grandmother's",
        nutritionExtras: { fiber: 6 },
      })
      .where(eq(recipesTable.id, source.id));
    await getTestDb()
      .insert(recipeCuisines)
      .values([
        { recipeId: source.id, cuisineId: moroccan!.id, order: 0 },
        { recipeId: source.id, cuisineId: fassi!.id, order: 1 },
      ]);
    const shareLinkId = await linkTo({ kind: "recipe", id: source.id });

    const [copy] = await copyRecipesToHousehold(reader, [
      { recipeId: source.id, savedFrom: { source: viaLink(shareLinkId), recipeId: source.id } },
    ]);

    // The reader's household never used Moroccan; Fassi is the sharer's own, so the import drops it.
    expect(await getRecipeFull(copy!.recipeId)).toMatchObject({
      notes: "Shown on the page",
      originCountry: "MA",
      originCountryName: "Morocco",
      originRegion: "Fez",
      provenanceNote: "Grandmother's",
      nutritionExtras: { fiber: 6 },
      cuisines: [expect.objectContaining({ id: moroccan!.id, name: "Moroccan" })],
    });
  });
});
