import { useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

/** An unfolded page's margin, and the gutter on the fold. */
const PAGE_MARGIN = 20;
const FOLD_GUTTER = 40;
// Where iOS puts the search tab's field on the Duo, measured: its distance from the screen's sides,
// up from the bottom with the keyboard down, and over the keyboard with it up.
const FIELD = { height: 48, closedRest: 28, closed: 24, unfolded: 152, rest: 72, keyboardGap: 8 };
/** The glass Close beside a floating field, with the gap before it. */
const FIELD_CLOSE = 56;

/** The window rules, here only. The Duo's side bar is iOS's right safe-area inset (84 pt). */
export function windowLayout(width: number, height: number, sideBar: number) {
  // The Duo open in landscape, split down the middle at `fold`.
  const unfolded = width > height && height >= 600;
  const rightColumn = width / 2 + FOLD_GUTTER / 2;
  // Unfolded, pages split 20-455 and 495-867.
  const columns = {
    left: { left: PAGE_MARGIN, width: width / 2 - FOLD_GUTTER / 2 - PAGE_MARGIN },
    gutter: FOLD_GUTTER,
    right: { left: rightColumn, width: width - sideBar - rightColumn },
  };

  return {
    width,
    sideBar,
    unfolded,
    fold: width / 2,
    columns,
    /** The search tab's field where there is a side bar, `top` up from the bottom; else null. */
    searchField(keyboard: number) {
      if (sideBar === 0) return null;
      if (keyboard === 0) {
        const left = unfolded ? rightColumn : FIELD.closedRest;

        return { left, width: width - sideBar - left, top: FIELD.rest };
      }
      const left = unfolded ? FIELD.unfolded : FIELD.closed;
      const top = keyboard + FIELD.height + FIELD.keyboardGap;

      return { left, width: width - 2 * left - FIELD_CLOSE, top };
    },
    /** How far a page with 20 pt sides reaches right, so unfolded it ends at the side bar. */
    endBleed: unfolded ? 20 : 0,
    /** What a sheet keeps clear: unfolded it floats centred, short of the side bar. */
    sheetSideBar: unfolded ? 0 : sideBar,
    /** Too short for cook mode's full peek slots: the Duo closed or unfolded sideways. */
    shortWithSideBar: sideBar > 0 && height < 700,
    /** The native bar under the top inset. The Duo ends it at 82: with a side bar it reports no
     * inset, and open upright (no iPhone is 600 pt wide) its 82 pt inset already holds the bar. */
    barHeight: sideBar > 0 ? 82 : width >= 600 && height > width ? 0 : 54,
    /** The page action and the timer are bar items iOS places; elsewhere the tab bar's accessory. */
    barItems: sideBar > 0,
    /** Search's field floats beside a side bar: its scope stays up, Categories lead, the count sits inline. */
    searchFieldFloats: sideBar > 0,
  };
}

export function useWindowLayout() {
  const { width, height } = useWindowDimensions();

  return windowLayout(width, height, useSideBar());
}

/** What content keeps clear on the right; 0 on every other iPhone. */
export function useSideBar() {
  return useSafeAreaInsets().right;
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
