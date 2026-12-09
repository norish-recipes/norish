import { describe, expect, it } from "vitest";

import { offeredPreferenceItems } from "@norish/shared-react/reader";

import { toggledHiddenItems } from "../utils/preferences-rules";

describe("the hidden items", () => {
  it("flip one, keeping the others in contract order", () => {
    const offered = offeredPreferenceItems(true);

    expect(toggledHiddenItems(["favorites"], offered, "conversion")).toEqual([
      "favorites",
      "conversion",
    ]);
    expect(toggledHiddenItems(["conversion", "favorites"], offered, "conversion")).toEqual([
      "favorites",
    ]);
  });

  it("carry a stored name that is not on offer, so turning timers back on restores it", () => {
    const offered = offeredPreferenceItems(false);

    expect(toggledHiddenItems(["timers", "favorites"], offered, "conversion")).toEqual([
      "favorites",
      "conversion",
      "timers",
    ]);
    expect(toggledHiddenItems(["newer"], offered, "favorites")).toEqual(["favorites", "newer"]);
  });

  it("carry a hidden section the Arrange sheet owns", () => {
    expect(toggledHiddenItems(["notes"], offeredPreferenceItems(true), "favorites")).toEqual([
      "favorites",
      "notes",
    ]);
  });
});
