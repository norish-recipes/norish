import type { Posture } from "@/lib/hinge-posture";
import type { ReactNode } from "react";
import type { EdgeInsets, Rect } from "react-native-safe-area-context";
import { createContext, createElement, use } from "react";
import { useWindowDimensions } from "react-native";
import {
  SafeAreaProvider,
  useSafeAreaFrame,
  useSafeAreaInsets,
} from "react-native-safe-area-context";
import { useHingePosture } from "@/lib/hinge-posture";

/** An unfolded page's margin, and the gutter on the fold. */
const PAGE_MARGIN = 20;
const FOLD_GUTTER = 40;
// Where iOS puts the search tab's field on the Duo, measured: its distance from the screen's sides,
// up from the bottom with the keyboard down, and over the keyboard with it up.
const FIELD = { height: 48, closedRest: 28, closed: 24, unfolded: 152, rest: 72, keyboardGap: 8 };
// Over the keyboard it grows upward from AX Large text, at the font scales iOS gives (measured: JS cannot
// read the native field's frame); up to AX Medium, and at rest, it keeps 48.
const FIELD_GROWTH: [fontScale: number, height: number][] = [
  [3.571, 79], // AX XXXL
  [3.143, 214 / 3], // AX XXL
  [2.643, 61], // AX XL
  [2.143, 51], // AX Large
];
/** The glass Close beside a floating field, with the gap before it. */
const FIELD_CLOSE = 56;
/** How far up from the screen's bottom the glass page action reaches beside a side bar, measured,
 * with the gap a control resting above it keeps. */
const GLASS_ACTION = 72 + 8;
/** Where iOS puts a screen's first side-bar item, cook mode's Close, from the screen's top: measured. */
const SIDE_BAR_ITEM_TOP = { closed: 174, unfolded: 124 };
/** A glass Close button's size. */
const CLOSE_SIZE = 40;
/** The recipe page's tab switch and the gap over it, under the title block. */
const TAB_SWITCH = { height: 44, gap: 16 };
/** Unfolded, the recipe photo's height in its column. */
const FRAMED_HERO = 272;

/** The scope chips over that field: a chip's height, the gap under them and the row's padding. */
const SCOPE = { chip: 36, gap: 8, padding: 6 };
/** How far the fade rises above the chips, where a Search list's last row ends clear of it. */
const ABOVE_CHIPS = 32;

/** The window rules, here only. The Duo's side bar is iOS's right safe-area inset (84 pt). */
export function windowLayout(
  width: number,
  height: number,
  sideBar: number,
  fontScale = 1,
  posture: Posture = "open"
) {
  // The Duo open in landscape, split down the middle at `fold`.
  const unfolded = width > height && height >= 600;
  // The Duo's inner display upright: no iPhone is 600 pt wide, and the cover screen has a side bar.
  const openUpright = sideBar === 0 && width >= 600 && height > width;
  // Half open upright the fold runs across the window: the top half stands, the bottom lies flat.
  // Sideways iOS reports the unfolded window, which already splits at the fold.
  const halfOpen =
    posture === "halfOpen" && openUpright ? { fold: height / 2, below: height - height / 2 } : null;
  // The Duo closed or unfolded sideways: too short for cook mode's full peek slots.
  const lowWithSideBar = sideBar > 0 && height < 700;
  const rightColumn = width / 2 + FOLD_GUTTER / 2;
  const endBleed = unfolded ? PAGE_MARGIN : 0;
  // Unfolded, pages split 20-455 and 495-867.
  const columns = {
    left: { left: PAGE_MARGIN, width: width / 2 - FOLD_GUTTER / 2 - PAGE_MARGIN },
    right: { left: rightColumn, width: width - sideBar - rightColumn },
  };

  const fieldHeight = FIELD_GROWTH.find(([scale]) => fontScale >= scale)?.[1] ?? FIELD.height;
  const searchField = (keyboard: number) => {
    if (sideBar === 0) return null;
    if (keyboard === 0) {
      const left = unfolded ? rightColumn : FIELD.closedRest;

      return { left, width: width - sideBar - left, top: FIELD.rest };
    }
    const left = unfolded ? FIELD.unfolded : FIELD.closed;
    const top = keyboard + fieldHeight + FIELD.keyboardGap;

    return { left, width: width - 2 * left - FIELD_CLOSE, top };
  };
  // The chips' row, padding included, `bottom` and `top` up from the screen's bottom.
  const searchScope = (keyboard: number) => {
    const field = searchField(keyboard);

    if (!field) return null;
    const bottom = field.top + SCOPE.gap - SCOPE.padding;

    return {
      left: field.left,
      width: field.width,
      bottom,
      top: bottom + SCOPE.chip + 2 * SCOPE.padding,
    };
  };

  return {
    width,
    height,
    sideBar,
    unfolded,
    /** Half open upright, where the fold crosses the window from its top and the flat half's
     * height under it; else null. */
    halfOpen,
    /** Cook mode lists the step's ingredients apart from it: beside it unfolded, past the fold half open. */
    cookSplit: unfolded || halfOpen !== null,
    columns,
    /** Unfolded, the side margins that centre a column as wide as the right one short of the side
     * bar; else null. */
    centredColumnSide: unfolded ? (width - sideBar - columns.right.width) / 2 : null,
    /** Unfolded, a pane from the screen's edge to the left column's end, and the gap after it
     * before a page whose 20 pt sides then fill the right column. */
    listPane: {
      width: columns.left.left + columns.left.width,
      gap: rightColumn - PAGE_MARGIN - (columns.left.left + columns.left.width),
    },
    /** The columns of rows that pad their own page-margin sides, `margin` wider each side. */
    rowColumns: {
      margin: PAGE_MARGIN,
      sides: [columns.left, columns.right].map(({ left, width: wide }) => ({
        x: left - PAGE_MARGIN,
        width: wide + 2 * PAGE_MARGIN,
      })),
    },
    /** The search tab's scope chips over its field where there is a side bar; else null. */
    searchScope,
    /** A Search list's end padding, so its last row clears the chips; else null. iOS's safe area
     * already insets the list by the resting field, so that part is left out. */
    searchListEnd: (keyboard: number) => {
      const scope = searchScope(keyboard);
      const rest = searchField(0);

      return scope && rest && scope.top + ABOVE_CHIPS - rest.top;
    },
    /** The page colour behind the chips and field, rising `fade` above them; else null. */
    searchFade: (keyboard: number) => {
      const scope = searchScope(keyboard);

      return (
        scope && {
          height: scope.top + ABOVE_CHIPS,
          solidFraction: scope.top / (scope.top + ABOVE_CHIPS),
        }
      );
    },
    /** Unfolded, a pane that stays in view while its page scrolls: `top` off the screen's top, at
     * most `maxHeight` tall. */
    pinnedPane: { top: PAGE_MARGIN, maxHeight: height - 2 * PAGE_MARGIN },
    /** Beside a side bar, where a control resting above the glass page action starts, up from the
     * bottom; else null. */
    glassActionRest: sideBar > 0 ? GLASS_ACTION : null,
    /** Beside a side bar, the end padding that keeps a page's last row 24 pt over the glass page
     * action; else null. */
    glassActionEnd: sideBar > 0 ? GLASS_ACTION + 16 : null,
    /** The recipe photo's height over a title block `block` tall (0 before it is measured); closed
     * it shrinks so the tab switch rests above the glass action, or stays full if the block is too tall. */
    recipeHero: (block: number, photo: { full: number; overlap: number; least: number }) => {
      if (unfolded) return FRAMED_HERO;
      if (sideBar === 0 || block === 0) return photo.full;
      const fitted = height - GLASS_ACTION - block - TAB_SWITCH.gap - TAB_SWITCH.height;
      const least = Math.min(photo.least, photo.full - GLASS_ACTION - TAB_SWITCH.height);

      return fitted + photo.overlap >= least
        ? Math.min(fitted + photo.overlap, photo.full)
        : photo.full;
    },
    /** How far a page with 20 pt sides reaches right, so unfolded it ends at the side bar. */
    endBleed,
    /** What a list running under the side bar pads on its right, so its rows end where a padded page's do. */
    underSideBar: sideBar - endBleed,
    /** Closed beside a side bar a timer row is too narrow for its name: its buttons wrap under it. */
    timerButtonsWrap: sideBar > 0 && !unfolded,
    /** What a sheet keeps clear: unfolded it floats centred, short of the side bar. */
    sheetSideBar: unfolded ? 0 : sideBar,
    shortWithSideBar: lowWithSideBar,
    /** Cook mode's peek slots: `short` there and in the standing half, half open; `below` the step,
     * a peek of the next one, except there. */
    cookPeeks: { short: lowWithSideBar || halfOpen !== null, below: !lowWithSideBar },
    /** Beside a side bar, a full-screen Close in the side bar where cook mode's sits; else null. */
    sideBarClose:
      sideBar > 0
        ? {
            top: unfolded ? SIDE_BAR_ITEM_TOP.unfolded : SIDE_BAR_ITEM_TOP.closed,
            right: (sideBar - CLOSE_SIZE) / 2,
          }
        : null,
    /** The native bar under the top inset. The Duo ends it at 82: with a side bar it reports no
     * inset, and open upright its 82 pt inset already holds the bar. */
    barHeight: sideBar > 0 ? 82 : openUpright ? 0 : 54,
    /** How far down a side-bar window's native bar centres its title, measured: the bar spans 24-82,
     * under a band it does not report as inset. Elsewhere the title sits in the bar's middle. */
    barTitleCentre: sideBar > 0 ? 48 : openUpright ? 0 : 27,
    /** Beside a side bar the page action and timer are bar items iOS places, and Search's field
     * floats (its scope stays up, Categories lead, the count sits inline). */
    barItems: sideBar > 0,
  };
}

export type WindowLayout = ReturnType<typeof windowLayout>;

function useLayout(posture: Posture) {
  const { fontScale } = useWindowDimensions();
  const { width, height } = useWindowSize();

  return windowLayout(width, height, useSideBar(), fontScale, posture);
}

/** The window rules, open flat: a posture change re-renders no screen that reads them. */
export const useWindowLayout = () => useLayout("open");

/** The window rules with the hinge's posture, for cook mode, the one screen that splits on it. */
export const useCookLayout = () => useLayout(useHingePosture());

const WindowAreaContext = createContext<{ insets: EdgeInsets; frame: Rect } | null>(null);

/** Hands the root provider's insets and frame, the window's, to every screen under it. */
export function WindowInsetsProvider({ children }: { children: ReactNode }) {
  const value = { insets: useSafeAreaInsets(), frame: useSafeAreaFrame() };

  return createElement(WindowAreaContext, { value }, children);
}

/** A full-screen modal's window, measured in it: UIKit stops laying out the views the modal covers,
 * so the root's frame keeps its size from before a fold until the modal closes. */
export function FullScreenWindow({ children }: { children: ReactNode }) {
  return createElement(SafeAreaProvider, null, createElement(WindowInsetsProvider, null, children));
}

/** The window's safe area. A native tab's own provider adds its bar, and UIKit leaves it unmeasured
 * while the tab is off screen, so it keeps the insets from before a turn or a fold until shown. */
export function useWindowInsets() {
  const nearest = useSafeAreaInsets();

  return use(WindowAreaContext)?.insets ?? nearest;
}

/** The window's size, from the event that brings its insets: iOS's own size lands a render sooner. */
export function useWindowSize() {
  const dimensions = useWindowDimensions();
  const { width, height } = use(WindowAreaContext)?.frame ?? dimensions;

  return { width, height };
}

/** What content keeps clear on the right; 0 on every other iPhone. */
export function useSideBar() {
  return useWindowInsets().right;
}

/** The side-bar rule for `Stack` screen options: `padded` clears the bar, and `edgeToEdge` runs a
 * screen under it, one that pads its own content or whose nested stack does. */
export function useSideBarScreens() {
  const sideBar = useSideBar();

  return {
    padded: { contentStyle: { paddingRight: sideBar } },
    edgeToEdge: { contentStyle: { paddingRight: 0 } },
  };
}
