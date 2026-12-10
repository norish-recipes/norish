import { windowLayout } from "@/lib/window-layout";
import { describe, expect, it, vi } from "vitest";

vi.mock("react-native", () => ({}));
vi.mock("react-native-safe-area-context", () => ({}));

describe("windowLayout", () => {
  it("splits the Duo unfolded in landscape at half its width", () => {
    expect(windowLayout(951, 669, 84)).toMatchObject({ unfolded: true, fold: 475.5, sideBar: 84 });
  });

  it("does not split the closed Duo, the unfolded Duo upright or an iPhone", () => {
    expect(windowLayout(466, 678, 84).unfolded).toBe(false);
    expect(windowLayout(669, 951, 0).unfolded).toBe(false);
    expect(windowLayout(402, 874, 0).unfolded).toBe(false);
    expect(windowLayout(874, 402, 0).unfolded).toBe(false);
  });

  it("runs a page to the side bar only unfolded in landscape", () => {
    expect(windowLayout(951, 669, 84).endBleed).toBe(20);
    expect(windowLayout(466, 678, 84).endBleed).toBe(0);
    expect(windowLayout(669, 951, 0).endBleed).toBe(0);
  });

  it("ends the bar lower on a side-bar window, which has no top inset", () => {
    expect(windowLayout(466, 678, 84).barHeight).toBe(82);
    expect(windowLayout(402, 874, 0).barHeight).toBe(54);
  });

  it("adds no bar under the top inset on the Duo upright, whose inset already holds it", () => {
    expect(windowLayout(669, 951, 0).barHeight).toBe(0);
  });

  it("keeps a sheet clear of the side bar only where the sheet reaches it", () => {
    expect(windowLayout(466, 678, 84).sheetSideBar).toBe(84);
    expect(windowLayout(951, 669, 84).sheetSideBar).toBe(0);
  });

  it("is shortWithSideBar only where a side bar window is low", () => {
    expect(windowLayout(466, 678, 84).shortWithSideBar).toBe(true);
    expect(windowLayout(951, 669, 84).shortWithSideBar).toBe(true);
    // An iPhone SE is as low, with no side bar: it keeps its layout.
    expect(windowLayout(375, 667, 0).shortWithSideBar).toBe(false);
  });

  it("draws bar items, not the accessory, only where there is a side bar", () => {
    expect(windowLayout(466, 678, 84).barItems).toBe(true);
    expect(windowLayout(951, 669, 84).barItems).toBe(true);
    // The Duo unfolded upright and every other iPhone keep the accessory.
    expect(windowLayout(669, 951, 0).barItems).toBe(false);
    expect(windowLayout(402, 874, 0).barItems).toBe(false);
  });
});

describe("searchFieldFloats", () => {
  it("floats Search's field only beside a side bar", () => {
    expect(windowLayout(466, 678, 84).searchFieldFloats).toBe(true);
    expect(windowLayout(951, 669, 84).searchFieldFloats).toBe(true);
    expect(windowLayout(669, 951, 0).searchFieldFloats).toBe(false);
    expect(windowLayout(402, 874, 0).searchFieldFloats).toBe(false);
  });
});

describe("fold columns", () => {
  it("splits an unfolded page 20-455 and 495-867, the gutter on the fold", () => {
    expect(windowLayout(951, 669, 84).columns).toEqual({
      left: { left: 20, width: 435.5 },
      gutter: 40,
      right: { left: 495.5, width: 371.5 },
    });
  });
});

describe("searchField", () => {
  const closed = windowLayout(466, 678, 84);
  const unfolded = windowLayout(951, 669, 84);

  it("sits left of the side bar with the keyboard down, unfolded in the right column", () => {
    expect(closed.searchField(0)).toEqual({ left: 28, width: 354, top: 72 });
    expect(unfolded.searchField(0)).toEqual({ left: 495.5, width: 371.5, top: 72 });
  });

  it("floats over the keyboard with room for its Close", () => {
    expect(closed.searchField(304)).toEqual({ left: 24, width: 362, top: 360 });
    expect(unfolded.searchField(264)).toEqual({ left: 152, width: 591, top: 320 });
  });

  it("is not placed on a window with no side bar", () => {
    expect(windowLayout(402, 874, 0).searchField(0)).toBeNull();
    expect(windowLayout(669, 951, 0).searchField(300)).toBeNull();
  });
});
