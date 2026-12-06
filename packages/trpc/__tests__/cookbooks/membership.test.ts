// @vitest-environment node
/**
 * The filing contract.
 *
 * Two things are worth pinning here, because both look wrong from outside:
 * filing needs view on the recipe and edit on the cookbook rather than edit on
 * both, and no membership mutation writes the recipe row (ADR-0027).
 */

import { TRPCError } from "@trpc/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  addRecipesToCookbook,
  createCookbook,
  getCookbookRow,
  listCookbookMemberIds,
  listCookbooksForRecipe,
  listEditableCookbooks,
  removeRecipesFromCookbook,
} from "../mocks/cookbooks-repository";
import { canAccessResource, policy, resetPermissionsMocks, sharers } from "../mocks/permissions";
import { cookbooks } from "../mocks/realtime/cookbooks";
import * as recipesRepository from "../mocks/recipes-repository";
import { createMockHousehold, createMockUser } from "../recipes/test-utils";

vi.mock("@norish/db/repositories/household-shares", () => import("../mocks/household-shares"));
vi.mock("@norish/db/repositories/cookbooks", () => import("../mocks/cookbooks-repository"));
vi.mock("@norish/db/repositories/recipes", () => import("../mocks/recipes-repository"));
vi.mock("@norish/db", () => import("../mocks/recipes-repository"));
vi.mock("@norish/auth/permissions", () => import("../mocks/permissions"));
vi.mock("@norish/shared-server/realtime/cookbooks", () => import("../mocks/realtime/cookbooks"));
vi.mock("@norish/shared-server/config/server-config-loader", () => import("../mocks/config"));
vi.mock("@norish/shared-server/cache/household", () => ({
  getCachedHouseholdForUser: vi.fn().mockResolvedValue(null),
}));

const { cookbooksRouter } = await import("../../src/routers/cookbooks");
const { router, createCallerFactory } = await import("../../src/trpc");

const appRouter = router({ cookbooks: cookbooksRouter });

const COOKBOOK_ID = "11111111-1111-4111-8111-111111111111";
const RECIPE_ID = "33333333-3333-4333-8333-333333333333";
const HIDDEN_ID = "44444444-4444-4444-8444-444444444444";
const GONE_ID = "55555555-5555-4555-8555-555555555555";

function callerFor(user = createMockUser()) {
  const household = createMockHousehold();

  return createCallerFactory(appRouter)({
    user,
    household: { id: household.id, name: household.name, users: household.users },
    connectionId: null,
    operationId: null,
  } as never);
}

function cookbookRow(overrides: Record<string, unknown> = {}) {
  return {
    id: COOKBOOK_ID,
    userId: "test-user-id",
    householdId: "test-household-id",
    title: "Weeknights",
    createdAt: new Date("2026-01-01T00:00:00Z"),
    updatedAt: new Date("2026-01-01T00:00:00Z"),
    version: 1,
    ...overrides,
  };
}

/** Every repository call that would write a recipe row. */
const RECIPE_WRITES = [
  "createRecipeWithRefs",
  "updateRecipeWithRefs",
  "updateRecipeCategories",
  "deleteRecipeById",
  "setActiveSystemForRecipe",
] as const;

function expectNoRecipeWrites() {
  for (const name of RECIPE_WRITES) {
    const fn = (recipesRepository as Record<string, unknown>)[name];

    if (typeof fn === "function" && "mock" in fn) {
      expect(fn, `${name} must not run for a membership mutation`).not.toHaveBeenCalled();
    }
  }
}

describe("cookbook membership", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetPermissionsMocks();
    recipesRepository.resetRecipesMocks();
    getCookbookRow.mockResolvedValue(cookbookRow());
    // The recipe is the household's own; the hidden one is another household's.
    recipesRepository.recipeHouseholds.set(RECIPE_ID, "test-household-id");
    recipesRepository.recipeHouseholds.set(HIDDEN_ID, "another-household");
  });

  it("files a recipe the reader can see but not edit", async () => {
    // Another household's recipe under view Everyone, edit Household: seen, never edited.
    await expect(
      callerFor().cookbooks.setMembership({
        cookbookId: COOKBOOK_ID,
        recipeIds: [HIDDEN_ID],
        isMember: true,
      })
    ).resolves.toMatchObject({ isMember: true });

    expect(addRecipesToCookbook).toHaveBeenCalledWith(COOKBOOK_ID, [HIDDEN_ID]);
    // Filing asks use of the recipe (view, then use) and edit of the cookbook.
    expect(canAccessResource.mock.calls.map((call) => call[0])).toEqual([
      "view",
      "use",
      "view",
      "edit",
    ]);
    expectNoRecipeWrites();
  });

  it("refuses filing a recipe only shared with the household, and files nothing", async () => {
    policy.view = "household";
    sharers.push("another-household");

    await expect(
      callerFor().cookbooks.setMembership({
        cookbookId: COOKBOOK_ID,
        recipeIds: [RECIPE_ID, HIDDEN_ID],
        isMember: true,
      })
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(addRecipesToCookbook).not.toHaveBeenCalled();
    expectNoRecipeWrites();
  });

  it("refuses filing a recipe the reader cannot see or that is gone, and files nothing", async () => {
    policy.view = "household";

    for (const missing of [HIDDEN_ID, GONE_ID]) {
      await expect(
        callerFor().cookbooks.setMembership({
          cookbookId: COOKBOOK_ID,
          recipeIds: [RECIPE_ID, missing],
          isMember: true,
        })
      ).rejects.toMatchObject({ code: "NOT_FOUND" });
    }
    expect(addRecipesToCookbook).not.toHaveBeenCalled();
  });

  it("takes out of the household's own cookbook a recipe it may no longer use or see", async () => {
    policy.view = "household";
    sharers.push("another-household");

    const result = await callerFor().cookbooks.setMembership({
      cookbookId: COOKBOOK_ID,
      recipeIds: [HIDDEN_ID, GONE_ID],
      isMember: false,
    });

    expect(removeRecipesFromCookbook).toHaveBeenCalledWith(COOKBOOK_ID, [HIDDEN_ID, GONE_ID]);
    expect(result.recipeIds).toEqual([HIDDEN_ID, GONE_ID]);
    // Taking out asks only edit of the cookbook.
    expect(canAccessResource.mock.calls.map((call) => call[0])).toEqual(["view", "edit"]);
  });

  it("refuses taking out of a cookbook the reader may not edit", async () => {
    getCookbookRow.mockResolvedValue(cookbookRow({ householdId: "another-household" }));

    await expect(
      callerFor().cookbooks.setMembership({
        cookbookId: COOKBOOK_ID,
        recipeIds: [RECIPE_ID],
        isMember: false,
      })
    ).rejects.toThrow(TRPCError);
    expect(removeRecipesFromCookbook).not.toHaveBeenCalled();
  });

  it("refuses a reader who cannot edit the cookbook", async () => {
    getCookbookRow.mockResolvedValue(cookbookRow({ householdId: "another-household" }));

    await expect(
      callerFor().cookbooks.setMembership({
        cookbookId: COOKBOOK_ID,
        recipeIds: [RECIPE_ID],
        isMember: true,
      })
    ).rejects.toThrow(TRPCError);
    expect(addRecipesToCookbook).not.toHaveBeenCalled();
  });

  it("takes recipes out again from the same mutation, without writing them", async () => {
    await callerFor().cookbooks.setMembership({
      cookbookId: COOKBOOK_ID,
      recipeIds: [RECIPE_ID, HIDDEN_ID],
      isMember: false,
    });

    expect(removeRecipesFromCookbook).toHaveBeenCalledWith(COOKBOOK_ID, [RECIPE_ID, HIDDEN_ID]);
    expect(addRecipesToCookbook).not.toHaveBeenCalled();
    expectNoRecipeWrites();
  });

  it("echoes one membership event on the cookbook, never on the recipes", async () => {
    await callerFor().cookbooks.setMembership({
      cookbookId: COOKBOOK_ID,
      recipeIds: [RECIPE_ID, HIDDEN_ID],
      isMember: true,
    });

    expect(cookbooks.publish).toHaveBeenCalledTimes(1);
    expect(cookbooks.publish).toHaveBeenCalledWith(
      "membershipChanged",
      { cookbookId: COOKBOOK_ID, recipeIds: [RECIPE_ID, HIDDEN_ID], isMember: true },
      { viewPolicy: "household", householdId: "test-household-id" }
    );
  });

  it("echoes to the household the cookbook is in at publish, after its Owner moved", async () => {
    getCookbookRow
      .mockResolvedValueOnce(cookbookRow())
      .mockResolvedValueOnce(cookbookRow({ householdId: "moved-to" }));

    await callerFor().cookbooks.setMembership({
      cookbookId: COOKBOOK_ID,
      recipeIds: [RECIPE_ID],
      isMember: true,
    });

    expect(cookbooks.publish).toHaveBeenCalledWith("membershipChanged", expect.anything(), {
      viewPolicy: "household",
      householdId: "moved-to",
    });
  });

  it("creates a cookbook already holding the recipe, in one step", async () => {
    createCookbook.mockResolvedValue({
      ...cookbookRow(),
      memberCount: 0,
      coverImages: [],
    });

    const result = await callerFor().cookbooks.create({
      title: "These two",
      recipeIds: [RECIPE_ID],
    });

    expect(addRecipesToCookbook).toHaveBeenCalledWith(COOKBOOK_ID, [RECIPE_ID]);
    expect(result.memberCount).toBe(1);
    expectNoRecipeWrites();
  });

  it("creates the cookbook with what still exists and is visible, leaving out the rest", async () => {
    policy.view = "household";
    createCookbook.mockResolvedValue({ ...cookbookRow(), memberCount: 0, coverImages: [] });

    const result = await callerFor().cookbooks.create({
      title: "Leftovers",
      recipeIds: [RECIPE_ID, HIDDEN_ID, GONE_ID],
    });

    expect(addRecipesToCookbook).toHaveBeenCalledWith(COOKBOOK_ID, [RECIPE_ID]);
    expect(result.memberCount).toBe(1);
    expect(cookbooks.publish).toHaveBeenCalledWith(
      "membershipChanged",
      { cookbookId: COOKBOOK_ID, recipeIds: [RECIPE_ID], isMember: true },
      expect.anything()
    );
  });

  it("offers the cookbooks the reader may edit, whatever is being filed", async () => {
    // Not scoped to a recipe: the answer is the same for every recipe page,
    // which is what lets the Warm Set guarantee filing Offline (ADR-0009).
    listEditableCookbooks.mockResolvedValue([
      { ...cookbookRow(), memberCount: 1, coverImages: [] },
    ]);

    const result = await callerFor().cookbooks.editable();

    expect(result).toHaveLength(1);
    expect(listEditableCookbooks).toHaveBeenCalledWith({
      userId: "test-user-id",
      householdId: "test-household-id",
    });
  });

  it("reports which recipes a cookbook holds, to whoever may see the cookbook", async () => {
    // Seeing a cookbook is enough: this says nothing a reader could not learn
    // by opening it, and it is what lets bulk-adding leave out what is
    // already in there.
    listCookbookMemberIds.mockResolvedValue([RECIPE_ID]);

    const result = await callerFor().cookbooks.memberIds({ cookbookId: COOKBOOK_ID });

    expect(result).toEqual([RECIPE_ID]);
    expect(listCookbookMemberIds).toHaveBeenCalledWith(
      { userId: "test-user-id", householdId: "test-household-id" },
      COOKBOOK_ID
    );
    expectNoRecipeWrites();
  });

  it("refuses the member ids of a cookbook the reader may not see", async () => {
    policy.view = "household";
    getCookbookRow.mockResolvedValue(cookbookRow({ householdId: "another-household" }));

    await expect(callerFor().cookbooks.memberIds({ cookbookId: COOKBOOK_ID })).rejects.toThrow(
      TRPCError
    );
    expect(listCookbookMemberIds).not.toHaveBeenCalled();
  });

  it("reports which cookbooks hold a recipe, for the panel and the card alike", async () => {
    listCookbooksForRecipe.mockResolvedValue([
      { ...cookbookRow(), memberCount: 1, coverImages: [] },
    ]);

    const result = await callerFor().cookbooks.forRecipe({ recipeId: RECIPE_ID });

    expect(result.map((cookbook) => cookbook.id)).toEqual([COOKBOOK_ID]);
  });
});
