import { describe, expect, it, vi } from "vitest";

import type { RecipeEnrichmentJobData } from "@norish/queue/contracts/job-types";
import type { FullRecipeDTO } from "@norish/shared/contracts";

const mocks = vi.hoisted(() => ({
  publishRecipe: vi.fn(async () => undefined),
  publishEnrichment: vi.fn(async () => undefined),
  publishLists: vi.fn(async () => undefined),
}));

const getHouseholdsSharedTo = vi.hoisted(() => vi.fn(async (): Promise<string[]> => []));
const announcePlannedRecipesChanged = vi.hoisted(() => vi.fn(async () => undefined));

vi.mock("@norish/shared-server/realtime/calendar-items", () => ({ announcePlannedRecipesChanged }));

vi.mock("@norish/db/repositories/household-shares", () => ({ getHouseholdsSharedTo }));
vi.mock("@norish/shared-server/config/server-config-loader", () => ({
  getRecipePermissionPolicy: vi.fn().mockResolvedValue({ view: "household" }),
}));
// The recipe lives in another household than the requester's (edit Everyone).
vi.mock("@norish/db/repositories/recipes", () => ({
  getRecipeHouseholdIds: vi.fn(
    async (ids: string[]) => new Map(ids.map((id) => [id, "owners-household"]))
  ),
}));
vi.mock("@norish/db/repositories/households", () => ({
  getHouseholdIdForUser: vi.fn().mockResolvedValue("household-1"),
}));
vi.mock("@norish/db/repositories/cookbooks", () => ({ getCookbookRow: vi.fn() }));
vi.mock("@norish/db/repositories/list-entries", () => ({
  LIST_KINDS: ["tag", "cuisine", "category"],
  recipeHouseholdId: vi.fn().mockResolvedValue("owners-household"),
}));
vi.mock("@norish/shared-server/realtime/lists", () => ({ lists: { publish: mocks.publishLists } }));
vi.mock("@norish/shared-server/logger", () => ({
  createLogger: () => ({ debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() }),
}));
vi.mock("@norish/shared-server/realtime/recipe-enrichment", () => ({
  recipeEnrichment: { publish: mocks.publishEnrichment },
}));
vi.mock("@norish/shared-server/realtime/recipes", () => ({
  recipes: { publish: mocks.publishRecipe },
}));

const { announceUsableRecipe, publishEnrichmentLifecycle, publishEnrichmentRecipeUpdated } =
  await import("../../src/enrichment/announce");

const data: RecipeEnrichmentJobData = {
  recipeId: "recipe-1",
  runId: "run-1",
  runSequence: 1,
  kind: "auto-tagging",
  userId: "user-1",
  householdId: "household-1",
  origin: "manual",
  requestedByUserId: "user-1",
};

describe("publishEnrichmentLifecycle", () => {
  it("includes requester identity only on a manual terminal failure", async () => {
    await publishEnrichmentLifecycle(data, "queued");
    await publishEnrichmentLifecycle(data, "failed");

    expect(mocks.publishRecipe.mock.calls[0]?.[2]).toEqual({
      viewPolicy: "household",
      householdId: "owners-household",
    });
    expect(mocks.publishRecipe.mock.calls[0]?.[1]).toEqual({
      recipeId: "recipe-1",
      runId: "run-1",
      runSequence: 1,
      kind: "auto-tagging",
      state: "queued",
      origin: "manual",
    });
    expect(mocks.publishRecipe.mock.calls[1]?.[1]).toEqual({
      recipeId: "recipe-1",
      runId: "run-1",
      runSequence: 1,
      kind: "auto-tagging",
      state: "failed",
      origin: "manual",
      requestedByUserId: "user-1",
    });
  });
});

describe("publishEnrichmentRecipeUpdated", () => {
  it("marks the canonical update as enrichment-originated, to the row's household at publish", async () => {
    // The DTO was read before its Owner moved; the row is in the Owner's household now.
    const recipe = { id: "recipe-1", householdId: "before-the-move" } as FullRecipeDTO;

    await publishEnrichmentRecipeUpdated(data, recipe);

    expect(mocks.publishRecipe).toHaveBeenCalledWith(
      "updated",
      { recipe, source: "enrichment", kind: data.kind },
      { viewPolicy: "household", householdId: "owners-household" }
    );
    // The Tags it wrote may be new entries of that household's list.
    expect(mocks.publishLists).toHaveBeenCalledWith(
      "changed",
      { kinds: ["tag"] },
      { viewPolicy: "household", householdId: "owners-household" }
    );
  });
});

describe("enrichment events and Household Shares", () => {
  it("tells the shared plans planning the recipe of a new picture, and of no other enrichment", async () => {
    const recipe = { id: "recipe-1", householdId: "owners-household" } as FullRecipeDTO;

    announcePlannedRecipesChanged.mockClear();
    await publishEnrichmentRecipeUpdated(data, recipe);
    expect(announcePlannedRecipesChanged).not.toHaveBeenCalled();

    await publishEnrichmentRecipeUpdated({ ...data, kind: "image-generation" }, recipe);
    expect(announcePlannedRecipesChanged).toHaveBeenCalledWith(["recipe-1"]);
  });

  it("keeps the run's status, its requester included, to the recipe's household", async () => {
    getHouseholdsSharedTo.mockResolvedValueOnce(["joneses"]);
    mocks.publishRecipe.mockClear();

    await publishEnrichmentLifecycle(data, "failed");

    expect(mocks.publishRecipe).toHaveBeenCalledOnce();
    expect(mocks.publishRecipe.mock.calls[0]?.[2]).toEqual({
      viewPolicy: "household",
      householdId: "owners-household",
    });
  });

  it("hands a receiving household the recipe, never which enrichment ran", async () => {
    const recipe = { id: "recipe-1", householdId: "owners-household" } as FullRecipeDTO;

    getHouseholdsSharedTo.mockResolvedValueOnce(["joneses"]);
    mocks.publishRecipe.mockClear();

    await publishEnrichmentRecipeUpdated(data, recipe);

    expect(mocks.publishRecipe.mock.calls).toEqual([
      [
        "updated",
        { recipe, source: "enrichment", kind: data.kind },
        { viewPolicy: "household", householdId: "owners-household" },
      ],
      ["updated", { recipe }, { viewPolicy: "household", householdId: "joneses" }],
    ]);
  });
});

describe("announceUsableRecipe", () => {
  const context = { userId: "user-1", householdId: "household-1" };

  it("announces a genuinely new recipe on the internal channel", async () => {
    await announceUsableRecipe({ status: "inserted", recipeId: "recipe-1" }, context);

    expect(mocks.publishEnrichment).toHaveBeenCalledWith(
      "recipeBecameUsable",
      { recipeId: "recipe-1", ...context },
      undefined
    );
  });

  it("stays quiet for an import that resolved to an existing recipe", async () => {
    await announceUsableRecipe({ status: "existing", recipeId: "recipe-1" }, context);
    await announceUsableRecipe(null, context);

    expect(mocks.publishEnrichment).not.toHaveBeenCalled();
  });
});
