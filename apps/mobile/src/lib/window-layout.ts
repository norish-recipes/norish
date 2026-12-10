import { useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

/** The window rules, here only. The Duo's side bar is iOS's right safe-area inset (84 pt). */
export function windowLayout(width: number, height: number, sideBar: number) {
  // The Duo open in landscape, split down the middle at `fold`.
  const unfolded = width > height && height >= 600;

  return {
    width,
    sideBar,
    unfolded,
    fold: width / 2,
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
