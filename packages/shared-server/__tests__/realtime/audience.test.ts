// @vitest-environment node
/** An event keeps to its own household's audience unless it opts into crossing a Household Share,
 * which only an event about a recipe's or cookbook's content does (ADR-0045). */
import { beforeEach, describe, expect, it, vi } from "vitest";

const stored = vi.hoisted(() => ({ receivers: [] as string[], view: "household" }));

vi.mock("@norish/shared-server/config/server-config-loader", () => ({
  getRecipePermissionPolicy: vi.fn(async () => ({ view: stored.view })),
}));
vi.mock("@norish/db/repositories/recipes", () => ({
  getRecipeHouseholdIds: vi.fn(async (ids: string[]) => new Map(ids.map((id) => [id, "smiths"]))),
}));
vi.mock("@norish/db/repositories/household-shares", () => ({
  getHouseholdsSharedTo: vi.fn(async () => stored.receivers),
}));
vi.mock("@norish/db/repositories/cookbooks", () => ({
  getCookbookRow: vi.fn(async () => ({ householdId: "smiths" })),
}));
vi.mock("@norish/db/repositories/households", () => ({
  getHouseholdIdForUser: vi.fn(async () => "smiths"),
}));
vi.mock("@norish/db/repositories/planned-items", () => ({
  getPlannedItemHouseholdId: vi.fn(async () => "smiths"),
}));

const {
  acrossShares,
  accountAudience,
  cookbookAudience,
  policyAudience,
  recipeAudience,
  shareAudiences,
  sharedCard,
} = await import("@norish/shared-server/realtime/audience");

const own = { viewPolicy: "household", householdId: "smiths" };

describe("realtime audiences and Household Shares", () => {
  beforeEach(() => {
    stored.receivers = ["joneses", "browns"];
    stored.view = "household";
  });

  it("keeps every audience to the household's own, whatever it shares", async () => {
    expect(await policyAudience("smiths")).toEqual(own);
    expect(await recipeAudience("recipe-1")).toEqual(own);
    expect(await cookbookAudience("cookbook-1")).toEqual(own);
    expect(await accountAudience("user-1")).toEqual(own);
  });

  it("crosses to the households shared with only when an event opts in", async () => {
    expect(await acrossShares(await recipeAudience("recipe-1"))).toEqual({
      ...own,
      sharedWith: ["joneses", "browns"],
    });
    expect(await acrossShares(null)).toBeNull();
    expect(await shareAudiences("smiths")).toEqual([
      { viewPolicy: "household", householdId: "joneses" },
      { viewPolicy: "household", householdId: "browns" },
    ]);
  });

  it("crosses nowhere when nothing is shared", async () => {
    stored.receivers = [];

    expect(await acrossShares(own)).toEqual(own);
    expect(await shareAudiences("smiths")).toEqual([]);
  });

  it("crosses nowhere under the Everyone policy, where every reader hears it already", async () => {
    stored.view = "everyone";

    expect(await acrossShares(await policyAudience("smiths"))).toEqual({
      viewPolicy: "everyone",
      householdId: "smiths",
    });
    expect(await shareAudiences("smiths")).toEqual([]);
  });

  it("hands a receiving household a card without the sharing household's ratings", () => {
    expect(sharedCard({ id: "r-1", averageRating: 4.5, ratingCount: 2 })).toEqual({
      id: "r-1",
      averageRating: null,
      ratingCount: 0,
    });
  });
});
