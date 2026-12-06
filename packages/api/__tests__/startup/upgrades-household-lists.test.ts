// @vitest-environment node
/** List names 0092 could not fold are folded at every boot until none waits, whatever else failed. */
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  oncePerVersion: vi.fn(),
  upgradeIngredients: vi.fn(),
  upgradeHouseholdNames: vi.fn(async () => 0),
  upgradeRecipeLines: vi.fn(async () => ({
    recipeLinesRead: 0,
    recipeLinesRewritten: 0,
    recipesSkipped: 0,
    recipesFoodsOrEstimateFailed: 0,
    groceriesRead: 0,
    groceriesRewritten: 0,
    recurringRead: 0,
    recurringRewritten: 0,
  })),
  foldPendingListEntries: vi.fn(),
}));

vi.mock("@norish/shared-server/logger", () => ({ dbLogger: { info: vi.fn(), warn: vi.fn() } }));
vi.mock("@norish/shared-server/ingredients/seed/catalogue-seed", () => ({
  oncePerVersion: mocks.oncePerVersion,
  readIngredientSeedState: vi.fn(async () => ({ correctionsVersion: 4, junkSeedVersion: 1 })),
  SEED_CORRECTIONS_VERSION: 4,
}));
vi.mock("@norish/shared-server/ingredients/seed/junk-pile", () => ({ JUNK_SEED_VERSION: 1 }));
vi.mock("@norish/db/repositories/upgrades", () => ({
  foldPendingListEntries: mocks.foldPendingListEntries,
}));
vi.mock("@norish/api/startup/upgrades/before-0-15-5-recipe-images", () => ({
  upgradeRecipeImageLayout: vi.fn(async () => 0),
}));
vi.mock("@norish/api/startup/upgrades/before-0-20-settings", () => ({
  upgradePromptCopies: vi.fn(),
  upgradeTaggingSettings: vi.fn(),
}));
vi.mock("@norish/api/startup/upgrades/before-0-22-dish-colours", () => ({
  upgradeDishColours: vi.fn(async () => 0),
}));
vi.mock("@norish/api/startup/upgrades/before-0-28-household-names", () => ({
  upgradeHouseholdNames: mocks.upgradeHouseholdNames,
}));
vi.mock("@norish/api/startup/upgrades/before-0-25-ingredients", () => ({
  upgradeIngredients: mocks.upgradeIngredients,
}));
vi.mock("@norish/api/startup/upgrades/before-0-28-recipe-lines", () => ({
  upgradeRecipeLines: mocks.upgradeRecipeLines,
}));
vi.mock("@norish/api/startup/upgrades/before-0-26-oauth-tokens", () => ({
  upgradeOAuthTokens: vi.fn(async () => 0),
}));

const { upgradeDataFromOlderReleases, upgradeLinesFromOlderReleases } =
  await import("@norish/api/startup/upgrades");

describe("the 0.28 list fold at boot", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.foldPendingListEntries.mockResolvedValue(2);
    mocks.upgradeIngredients.mockResolvedValue({ rows: 0, links: 0 });
  });

  it("runs although an earlier upgrade failed", async () => {
    mocks.oncePerVersion.mockImplementation(async (_key, _version, { pass }) => await pass(0));
    mocks.upgradeIngredients.mockRejectedValue(new Error("catalogue down"));

    await upgradeDataFromOlderReleases();

    expect(mocks.foldPendingListEntries).toHaveBeenCalledOnce();
  });

  it("runs again at a boot whose version already ran, and its failure stops nothing", async () => {
    mocks.oncePerVersion.mockResolvedValue(null);
    mocks.foldPendingListEntries.mockRejectedValue(new Error("deadlock"));

    await expect(upgradeDataFromOlderReleases()).resolves.toBeUndefined();
    expect(mocks.foldPendingListEntries).toHaveBeenCalledOnce();
  });
});

describe("the data upgrades by version", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.foldPendingListEntries.mockResolvedValue(0);
    mocks.upgradeIngredients.mockResolvedValue({ rows: 0, links: 0 });
  });

  it.each([
    ["below 1 runs every pass", 0, true, true],
    ["at 1 runs only the household names", 1, false, true],
    ["at 3 runs none, households not renamed again", 3, false, false],
  ])("an instance %s", async (_case, from, older, names) => {
    mocks.oncePerVersion.mockImplementation(async (_key, _version, { pass }) => await pass(from));

    await upgradeDataFromOlderReleases();

    expect(mocks.upgradeIngredients).toHaveBeenCalledTimes(older ? 1 : 0);
    expect(mocks.upgradeHouseholdNames).toHaveBeenCalledTimes(names ? 1 : 0);
  });

  it("records version 2 before the seed corrections, and 4 after the line pass", async () => {
    mocks.oncePerVersion.mockResolvedValue(null);

    await upgradeDataFromOlderReleases();
    await upgradeLinesFromOlderReleases();

    expect(mocks.oncePerVersion.mock.calls.map(([key, version]) => [key, version])).toEqual([
      ["upgradesVersion", 2],
      ["upgradesVersion", 4],
    ]);
  });

  it.each([
    ["below 2 waits for the earlier passes", 1, null],
    ["at 2 runs the whole line pass", 2, { sizesOnly: false }],
    ["at 3, upgraded by an earlier 0.28 RC, moves only its sizes", 3, { sizesOnly: true }],
    ["at 4 leaves it", 4, null],
  ])("the line pass on an instance %s", async (_case, from, options) => {
    mocks.oncePerVersion.mockImplementation(async (_key, _version, { pass }) => await pass(from));

    await upgradeLinesFromOlderReleases();

    expect(mocks.upgradeRecipeLines.mock.calls).toEqual(options ? [[options]] : []);
    expect(mocks.upgradeHouseholdNames).not.toHaveBeenCalled();
  });
});
