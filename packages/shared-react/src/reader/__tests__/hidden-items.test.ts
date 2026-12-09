import { describe, expect, it } from "vitest";

import {
  ARRANGE_ONLY,
  HIDDEN_ITEMS,
  hiddenItemVisibility,
  offeredHiddenItems,
  offeredPreferenceItems,
  partitionHiddenItems,
} from "../hidden-items";

describe("offeredHiddenItems", () => {
  const preferences = HIDDEN_ITEMS.filter((item) => !ARRANGE_ONLY.some((own) => own === item));

  it("leaves out timers when the deployment has them off", () => {
    expect(offeredHiddenItems(true)).toEqual(preferences);
    expect(offeredHiddenItems(false)).toEqual(preferences.filter((item) => item !== "timers"));
  });

  it("does not offer the sections only the Arrange panel owns", () => {
    expect(offeredHiddenItems(true)).not.toContain("ingredients");
    expect(HIDDEN_ITEMS).toEqual(expect.arrayContaining([...ARRANGE_ONLY]));
  });
});

describe("offeredPreferenceItems", () => {
  it("offers only what is not a section, and drops timers the deployment has off", () => {
    expect(offeredPreferenceItems(true)).toEqual([
      "favorites",
      "conversion",
      "timers",
      "ingredientIcons",
    ]);
    expect(offeredPreferenceItems(false)).not.toContain("timers");
  });
});

describe("partitionHiddenItems", () => {
  it("splits a stored list into what a control can offer and what it must carry", () => {
    // Selected names come back in contract order, whatever order they were stored.
    expect(
      partitionHiddenItems(["something-newer", "rating", "notes"], offeredHiddenItems(true))
    ).toEqual({
      selected: ["notes", "rating"],
      carried: ["something-newer"],
    });
  });

  it("splits an empty list into nothing and nothing", () => {
    expect(partitionHiddenItems([], offeredHiddenItems(true))).toEqual({
      selected: [],
      carried: [],
    });
  });

  it("carries a known name a control is not currently offering", () => {
    const offered = HIDDEN_ITEMS.filter((item) => item !== "timers");

    expect(partitionHiddenItems(["timers", "rating"], offered)).toEqual({
      selected: ["rating"],
      carried: ["timers"],
    });
  });
});

describe("hiddenItemVisibility", () => {
  it("shows what is not hidden", () => {
    expect(hiddenItemVisibility(["rating", "favorites", "fromANewerVersion"])).toMatchObject({
      showRatings: false,
      showFavorites: false,
      showNotes: true,
    });
  });
});
