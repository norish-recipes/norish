import { windowLayout } from "@/lib/window-layout";
import { describe, expect, it, vi } from "vitest";

vi.mock("react-native", () => ({}));
vi.mock("react-native-safe-area-context", () => ({}));

describe("windowLayout", () => {
  it("splits the Duo unfolded in landscape at half its width", () => {
    expect(windowLayout(951, 669, 84)).toMatchObject({ unfolded: true, sideBar: 84 });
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

  it("pads a list under the side bar to where a padded page's rows end", () => {
    expect(windowLayout(466, 678, 84).underSideBar).toBe(84);
    expect(windowLayout(951, 669, 84).underSideBar).toBe(64);
    expect(windowLayout(402, 874, 0).underSideBar).toBe(0);
  });

  it("centres a column as wide as the right one only unfolded", () => {
    const unfolded = windowLayout(951, 669, 84);

    expect(unfolded.centredColumnSide! * 2 + unfolded.columns.right.width + 84).toBe(951);
    expect(windowLayout(466, 678, 84).centredColumnSide).toBeNull();
    expect(windowLayout(402, 874, 0).centredColumnSide).toBeNull();
  });

  it("puts a full-screen Close in the side bar, under its status, only beside one", () => {
    expect(windowLayout(466, 678, 84).sideBarClose).toEqual({ top: 174, right: 22 });
    expect(windowLayout(951, 669, 84).sideBarClose).toEqual({ top: 124, right: 22 });
    expect(windowLayout(669, 951, 0).sideBarClose).toBeNull();
    expect(windowLayout(402, 874, 0).sideBarClose).toBeNull();
  });

  it("wraps a timer row's buttons only on the closed Duo", () => {
    expect(windowLayout(466, 678, 84).timerButtonsWrap).toBe(true);
    expect(windowLayout(951, 669, 84).timerButtonsWrap).toBe(false);
    expect(windowLayout(669, 951, 0).timerButtonsWrap).toBe(false);
    expect(windowLayout(402, 874, 0).timerButtonsWrap).toBe(false);
  });

  it("ends the bar lower on a side-bar window, which has no top inset", () => {
    expect(windowLayout(466, 678, 84).barHeight).toBe(82);
    expect(windowLayout(402, 874, 0).barHeight).toBe(54);
  });

  it("centres a side-bar window's bar title in the bar, below the band it does not report", () => {
    expect(windowLayout(951, 669, 84).barTitleCentre).toBe(48);
    expect(windowLayout(466, 678, 84).barTitleCentre).toBe(48);
    expect(windowLayout(402, 874, 0).barTitleCentre).toBe(27);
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

describe("windowLayout().barTitleRoom", () => {
  it("leaves the bar's buttons and the avatar their room", () => {
    const { barTitleRoom } = windowLayout(402, 874, 0);

    expect([0, 1, 2].map(barTitleRoom)).toEqual([306, 250, 192]);
    expect(windowLayout(390, 844, 0).barTitleRoom(2)).toBe(180);
    expect(windowLayout(390, 844, 0, 1.2).barTitleRoom(2)).toBe(168);
  });

  it("leaves only the avatar its room beside a side bar, and unfolded gives the first column", () => {
    expect(windowLayout(466, 678, 84).barTitleRoom(2)).toBe(306);
    expect(windowLayout(951, 669, 84).barTitleRoom(3)).toBe(435.5);
  });
});

describe("fold columns", () => {
  it("splits an unfolded page 20-455 and 495-867, the gutter on the fold", () => {
    expect(windowLayout(951, 669, 84).columns).toEqual({
      left: { left: 20, width: 435.5 },
      right: { left: 495.5, width: 371.5 },
    });
  });

  it("draws a list pane to the left column's end, its page's 20 pt sides then filling the right", () => {
    expect(windowLayout(951, 669, 84).listPane).toMatchObject({ width: 455.5, gap: 20 });
  });
});

describe("right to left, where the side bar stays on the screen's right", () => {
  const unfolded = windowLayout(951, 669, 84, 1, true);
  const closed = windowLayout(466, 678, 84, 1, true);
  // React Native counts `left` from the screen's right there, and a page starts past the side bar.
  const onScreen = ({ left, width }: { left: number; width: number }) => {
    const end = 951 - unfolded.barRoom.left - left;

    return [end - width, end];
  };

  it("mirrors the fold's columns, the first one ending at the side bar", () => {
    expect(onScreen(unfolded.columns.left)).toEqual([495.5, 867]);
    expect(onScreen(unfolded.columns.right)).toEqual([20, 455.5]);
  });

  it("clears the side bar on the side it is on", () => {
    expect(closed.barSide.padding(84)).toEqual({ paddingLeft: 84 });
    expect(closed.actionPill).toMatchObject({ left: 84, bottom: 24 });
    expect(closed.sideBarClose).toEqual({ top: 174, left: 22 });
    expect(windowLayout(466, 678, 84).actionPill).toMatchObject({ right: 84, bottom: 24 });
  });

  it("keeps the scope chips on the mirrored field, clear of the tab bar", () => {
    const screenEnd = (width: number, scope: { left: number } | null) =>
      scope && width - 84 - scope.left;

    expect(screenEnd(466, closed.searchScope(0))).toBe(382);
    expect(screenEnd(466, closed.searchScope(304))).toBe(442);
    expect(screenEnd(951, unfolded.searchScope(0))).toBe(455.5);
    expect(screenEnd(951, unfolded.searchScope(264))).toBe(799);
    expect(unfolded.searchScope(0)?.width).toBe(371.5);
  });

  it("ends the pinned pane above the page action, which is on its side there", () => {
    const { pinnedPane, glassActionRest } = unfolded;

    expect(pinnedPane.top + pinnedPane.maxHeight).toBe(669 - (glassActionRest ?? 0));
  });

  it("leaves an iPhone without a side bar as it is", () => {
    expect(windowLayout(402, 874, 0, 1, true).barRoom).toEqual({ left: 0, right: 0 });
  });
});

describe("the search field under the scope chips", () => {
  const closed = windowLayout(466, 678, 84);
  const unfolded = windowLayout(951, 669, 84);

  it("sits left of the side bar with the keyboard down, unfolded in the right column", () => {
    expect(closed.searchScope(0)).toEqual({ left: 28, width: 354, bottom: 74, top: 122 });
    expect(unfolded.searchScope(0)).toEqual({ left: 495.5, width: 371.5, bottom: 74, top: 122 });
  });

  it("floats over the keyboard with room for its Close", () => {
    expect(closed.searchScope(304)).toMatchObject({ left: 24, width: 362, bottom: 362 });
    expect(unfolded.searchScope(264)).toMatchObject({ left: 152, width: 591, bottom: 322 });
  });

  it("is not placed on a window with no side bar", () => {
    expect(windowLayout(402, 874, 0).searchScope(0)).toBeNull();
    expect(windowLayout(669, 951, 0).searchScope(300)).toBeNull();
  });

  it("grows upward over the keyboard from AX Large text, as measured on the closed Duo", () => {
    // Font scale to the field's measured height over a 304 pt keyboard, and the list's end above it.
    const measured: [number, number][] = [
      [1, 48],
      [1.353, 48],
      [1.786, 48],
      [2.143, 51],
      [2.643, 61],
      [3.143, 71.33],
      [3.571, 79],
    ];

    for (const [fontScale, height] of measured) {
      const layout = windowLayout(466, 678, 84, fontScale);

      expect(layout.searchScope(304)?.bottom).toBeCloseTo(304 + height + 10, 1);
      expect(layout.searchListEnd(304)).toBeCloseTo(304 + height + 18, 1);
      expect(layout.searchScope(0)?.bottom).toBe(74);
    }
  });
});

describe("Search over a floating field", () => {
  const closed = windowLayout(466, 678, 84);
  const unfolded = windowLayout(951, 669, 84);

  it("puts the chips' row over the field, as wide as it", () => {
    expect(closed.searchScope(0)).toEqual({ left: 28, width: 354, bottom: 74, top: 122 });
    expect(unfolded.searchScope(264)).toEqual({ left: 152, width: 591, bottom: 322, top: 370 });
  });

  it("ends every list above the chips, keyboard up or down, past iOS's own inset", () => {
    expect(closed.searchListEnd(0)).toBe(82);
    expect(closed.searchListEnd(304)).toBe(370);
    expect(unfolded.searchListEnd(264)).toBe(330);
  });

  it("fades the page colour in above the chips, solid behind them", () => {
    expect(closed.searchFade(0)).toEqual({ height: 154, solidFraction: 122 / 154 });
  });

  it("leaves every other iPhone its own ends", () => {
    const iphone = windowLayout(402, 874, 0);

    expect(iphone.searchScope(0)).toBeNull();
    expect(iphone.searchListEnd(300)).toBeNull();
    expect(iphone.searchFade(0)).toBeNull();
  });
});

describe("windowLayout's pinned pane and glass action", () => {
  it("pins a pane 20 pt under the top, as tall as the screen less both margins", () => {
    expect(windowLayout(951, 669, 84).pinnedPane).toEqual({ top: 20, maxHeight: 629 });
  });

  it("ends a page 96 pt up beside a side bar, clear of the glass page action; nowhere else", () => {
    expect(windowLayout(466, 678, 84).glassActionEnd).toBe(96);
    expect(windowLayout(951, 669, 84).glassActionEnd).toBe(96);
    expect(windowLayout(402, 874, 0).glassActionEnd).toBeNull();
  });

  it("rests a control on the glass page action, 80 pt up, beside a side bar only", () => {
    expect(windowLayout(466, 678, 84).glassActionRest).toBe(80);
    expect(windowLayout(402, 874, 0).glassActionRest).toBeNull();
  });
});

describe("windowLayout().recipeHero", () => {
  const photo = { full: 430, overlap: 48, least: 276 };
  const empty = { full: 310, overlap: 48, least: 164 };
  const closed = windowLayout(466, 678, 84);
  // Where a control resting above the closed Duo's glass action ends, 80 pt up from the bottom.
  const actionLine = 678 - 80;
  // The switch's top and bottom on the screen under a photo `hero` tall and a block `block` tall.
  const switchAt = (hero: number, block: number, overlap = 48) => {
    const top = hero - overlap + block + 16;

    return { top, bottom: top + 44 };
  };

  it("keeps a normal iPhone's and the upright Duo's photo full", () => {
    expect(windowLayout(402, 874, 0).recipeHero(300, photo)).toBe(430);
    expect(windowLayout(669, 951, 0).recipeHero(300, photo)).toBe(430);
    expect(windowLayout(402, 874, 0).recipeHero(300, empty)).toBe(310);
  });

  it("frames the photo at 272 unfolded", () => {
    expect(windowLayout(951, 669, 84).recipeHero(300, photo)).toBe(272);
  });

  it("stays full closed until the title block is measured", () => {
    expect(closed.recipeHero(0, photo)).toBe(430);
  });

  it("rests the switch above the glass action under a block that fits", () => {
    const hero = closed.recipeHero(220, photo);

    expect(hero).toBeLessThan(430);
    expect(switchAt(hero, 220).bottom).toBe(actionLine);
  });

  it("never leaves the switch under the glass action, a photo or none, whatever the block", () => {
    for (const bounds of [photo, empty]) {
      for (let block = 1; block <= 700; block++) {
        const hero = closed.recipeHero(block, bounds);
        const { top, bottom } = switchAt(hero, block);

        expect(hero).toBeLessThanOrEqual(bounds.full);
        expect(bottom <= actionLine || top >= 678, `block ${block}, hero ${hero}`).toBe(true);
      }
    }
  });

  it("shrinks an empty box from its own height, not a photo's", () => {
    expect(closed.recipeHero(300, empty)).toBe(closed.recipeHero(300, photo));
    expect(closed.recipeHero(100, empty)).toBe(310);
  });
});

describe("the recipe page's tab switch and its swipe", () => {
  it("comes back under an iPhone's floating buttons, and at the page's top beside a side bar", () => {
    expect(windowLayout(402, 874, 0).tabSwitch.top(116)).toBe(116);
    expect(windowLayout(466, 678, 84).tabSwitch.top(0)).toBe(20);
    expect(windowLayout(951, 669, 84).tabSwitch.top(0)).toBe(20);
  });

  it("comes back under iOS's tap to scroll to the top only beside a side bar", () => {
    expect(windowLayout(402, 874, 0).tabSwitch.underTopTap).toBe(false);
    expect(windowLayout(669, 951, 0).tabSwitch.underTopTap).toBe(false);
    for (const rtl of [false, true]) {
      expect(windowLayout(466, 678, 84, 1, rtl).tabSwitch.underTopTap).toBe(true);
      expect(windowLayout(951, 669, 84, 1, rtl).tabSwitch.underTopTap).toBe(true);
    }
  });

  it("keeps the shortest tab tall enough to end at the screen's bottom with the switch at its top", () => {
    const { top, height, gap, tabLeast } = windowLayout(402, 874, 0).tabSwitch;

    expect(top(116) + height + gap + tabLeast(116, 100) + 100).toBe(874);
  });

  it("keeps the next tab off the screen or under the side bar closed, and past its column's margins unfolded", () => {
    expect(windowLayout(402, 874, 0).tabSwipe).toEqual({ width: 362, travel: 402 });
    expect(windowLayout(466, 678, 84).tabSwipe).toEqual({ width: 342, travel: 382 });
    const { tabSwipe, columns } = windowLayout(951, 669, 84);

    expect(tabSwipe).toEqual({ width: columns.right.width, travel: columns.right.width + 40 });
  });
});

describe("cook mode's split", () => {
  it("splits only unfolded, never upright, closed or on an iPhone", () => {
    expect(windowLayout(951, 669, 84)).toMatchObject({ unfolded: true });
    expect(windowLayout(669, 951, 0)).toMatchObject({
      unfolded: false,
      cookPeeks: { short: false, below: true },
    });
    expect(windowLayout(466, 678, 84)).toMatchObject({ unfolded: false });
    expect(windowLayout(402, 874, 0)).toMatchObject({ unfolded: false });
  });

  it("gives the closed Duo short peeks with none below the step", () => {
    expect(windowLayout(466, 678, 84).cookPeeks).toEqual({ short: true, below: false });
  });
});
