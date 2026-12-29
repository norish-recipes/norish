import type { ReactNode } from "react";
import type { EdgeInsets, Rect } from "react-native-safe-area-context";
import { createContext, createElement, use, useMemo } from "react";
import { I18nManager, useWindowDimensions } from "react-native";
import * as SafeArea from "react-native-safe-area-context";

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
/** Beside a side bar the glass page action's height and its gap over the screen's bottom, measured
 * where iOS put it; `GLASS_ACTION` is how far up it reaches, with the gap a control above it keeps. */
const ACTION_PILL = { height: 48, bottom: 24 };
const GLASS_ACTION = ACTION_PILL.bottom + ACTION_PILL.height + 8;
/** Where iOS puts a screen's first side-bar item, cook mode's Close, from the screen's top: measured. */
const SIDE_BAR_ITEM_TOP = { closed: 174, unfolded: 124 };
/** A glass Close button's size. */
const CLOSE_SIZE = 40;
/** A tab root's native bar, measured: its widest side margin, the glass of the avatar or one button,
 * what each further button adds, the least gap between items, and what large text adds to a button. */
const BAR = { margin: 20, glass: 44, nextButton: 58, gap: 12, largeText: 6 };
/** The recipe page's tab switch, and the gap over and under it. */
const TAB_SWITCH = { height: 44, gap: 16 };
/** Unfolded, the recipe photo's height in its column. */
const FRAMED_HERO = 272;

/** The scope chips over that field: a chip's height, the gap under them and the row's padding. */
const SCOPE = { chip: 36, gap: 8, padding: 6 };
/** How far the fade rises above the chips, where a Search list's last row ends clear of it. */
const ABOVE_CHIPS = 32;

/** The window rules, here only. The Duo's side bar is iOS's right safe-area inset (84 pt). In right to
 * left (`rtl`) the bar stays on the screen's right, where a page starts: React Native swaps left and right. */
export function windowLayout(
  width: number,
  height: number,
  sideBar: number,
  fontScale = 1,
  rtl = false
) {
  // The Duo open in landscape, split down the middle at `fold`.
  const unfolded = width > height && height >= 600;
  // The Duo's inner display upright: no iPhone is 600 pt wide, and the cover screen has a side bar.
  const openUpright = sideBar === 0 && width >= 600 && height > width;
  // The Duo closed or unfolded sideways: too short for cook mode's full peek slots.
  const lowWithSideBar = sideBar > 0 && height < 700;
  const halfPane = width / 2 - FOLD_GUTTER / 2;
  const endBleed = unfolded ? PAGE_MARGIN : 0;
  /** What the side bar takes of a page, by the style side it is on. */
  const barRoom = { left: rtl ? sideBar : 0, right: rtl ? 0 : sideBar };
  const barSide = {
    padding: (room: number) => (rtl ? { paddingLeft: room } : { paddingRight: room }),
    margin: (room: number) => (rtl ? { marginLeft: room } : { marginRight: room }),
    place: (from: number) => (rtl ? { left: from } : { right: from }),
  };
  // Unfolded, pages split 20-455 and 495-867, measured from where a page clear of the side bar starts.
  const marginColumn = halfPane - PAGE_MARGIN;
  const barColumn = halfPane - sideBar;
  const firstColumn = {
    left: rtl ? 0 : PAGE_MARGIN,
    width: rtl ? barColumn : marginColumn,
  };
  const columns = {
    left: firstColumn,
    right: {
      left: firstColumn.left + firstColumn.width + FOLD_GUTTER,
      width: rtl ? marginColumn : barColumn,
    },
  };

  const fieldHeight = FIELD_GROWTH.find(([scale]) => fontScale >= scale)?.[1] ?? FIELD.height;
  const searchField = (keyboard: number) => {
    if (sideBar === 0) return null;
    if (keyboard === 0) {
      if (unfolded) return { left: columns.right.left, width: barColumn, top: FIELD.rest };
      const clear = width - sideBar - FIELD.closedRest;

      // In right to left the field runs on under the tab bar; what sits over it ends at the side bar.
      return rtl
        ? { left: 0, width: clear - FIELD_CLOSE, top: FIELD.rest }
        : { left: FIELD.closedRest, width: clear, top: FIELD.rest };
    }
    const left = unfolded ? FIELD.unfolded : FIELD.closed;
    const top = keyboard + fieldHeight + FIELD.keyboardGap;

    return { left: left - barRoom.left, width: width - 2 * left - FIELD_CLOSE, top };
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

  // Beside a side bar no floating button is above the page, so the switch goes to the page's margin.
  const switchTop = (header: number) => (sideBar > 0 ? PAGE_MARGIN : header);

  return {
    width,
    height,
    sideBar,
    unfolded,
    barRoom,
    /** Styles for a page's side with the side bar, whichever the language puts it on. */
    barSide,
    columns,
    /** The gap on the fold, between the columns. */
    foldGutter: FOLD_GUTTER,
    /** Unfolded, what the right column leaves to the screen's end. */
    endRoom: rtl ? PAGE_MARGIN : sideBar,
    /** Unfolded, the side margins that centre a column as wide as the right one short of the side
     * bar; else null. */
    centredColumnSide: unfolded ? (width - sideBar - barColumn) / 2 : null,
    /** Unfolded, a pane from the screen's edge to the left column's end, and the gap after it
     * before a page whose 20 pt sides then fill the right column, ending at the side bar if
     * `pageBesideBar`. */
    listPane: {
      width: halfPane,
      gap: FOLD_GUTTER - PAGE_MARGIN,
      pageBesideBar: !rtl,
    },
    /** The columns of rows that pad their own page-margin sides, `margin` wider each side; each `x`
     * from where a page clear of the side bar starts. */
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
     * most `maxHeight` tall, which in right to left ends it over the glass page action. */
    pinnedPane: {
      top: PAGE_MARGIN,
      maxHeight: height - PAGE_MARGIN - (rtl ? GLASS_ACTION : PAGE_MARGIN),
    },
    /** Beside a side bar, the glass page action's height and place: its edge at the side bar,
     * `bottom` up from the screen's bottom; else null. */
    actionPill: sideBar > 0 ? { ...ACTION_PILL, ...barSide.place(sideBar) } : null,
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
    /** The recipe page's tab switch: how far under the screen's top a swipe from below brings it, under
     * floating buttons that reach `header`; and the least height of a tab that then ends `end` over the bottom. */
    tabSwitch: {
      ...TAB_SWITCH,
      top: switchTop,
      /** Whether that is in the top strip where iOS takes any tap as "scroll to the top". */
      underTopTap: sideBar > 0,
      tabLeast: (header: number, end: number) =>
        height - switchTop(header) - TAB_SWITCH.height - TAB_SWITCH.gap - end,
    },
    /** A swipe between the recipe page's tabs: their `width`, and the `travel` to the one beside it,
     * which waits past the screen's side or the side bar's, or unfolded past the column's margins. */
    tabSwipe: unfolded
      ? { width: columns.right.width, travel: columns.right.width + 2 * PAGE_MARGIN }
      : { width: width - sideBar - 2 * PAGE_MARGIN, travel: width - sideBar },
    /** What a page or column keeps on its sides. */
    pageMargin: PAGE_MARGIN,
    /** How far a page with 20 pt sides reaches out, so unfolded it ends at the side bar. */
    endBleed,
    /** What a list running under the side bar pads there, so its rows end where a padded page's do. */
    underSideBar: sideBar - endBleed,
    /** Where a page with 20 pt sides starts, from the screen's edge. */
    pageStart: rtl ? sideBar - endBleed : 0,
    /** Closed beside a side bar a timer row is too narrow for its name: its buttons wrap under it. */
    timerButtonsWrap: sideBar > 0 && !unfolded,
    /** What a sheet keeps clear: unfolded it floats centred, short of the side bar. */
    sheetSideBar: unfolded ? 0 : sideBar,
    shortWithSideBar: lowWithSideBar,
    /** Cook mode's peek slots: `short` there; `below` the step, a peek of the next one, except there. */
    cookPeeks: { short: lowWithSideBar, below: !lowWithSideBar },
    /** Beside a side bar, a full-screen Close in the side bar where cook mode's sits; else null. */
    sideBarClose:
      sideBar > 0
        ? {
            top: unfolded ? SIDE_BAR_ITEM_TOP.unfolded : SIDE_BAR_ITEM_TOP.closed,
            ...barSide.place((sideBar - CLOSE_SIZE) / 2),
          }
        : null,
    /** The native bar under the top inset. The Duo ends it at 82: with a side bar it reports no
     * inset, and open upright its 82 pt inset already holds the bar. */
    barHeight: sideBar > 0 ? 82 : openUpright ? 0 : 54,
    /** How far down a side-bar window's native bar centres its title, measured: the bar spans 24-82,
     * under a band it does not report as inset. Elsewhere the title sits in the bar's middle. */
    barTitleCentre: sideBar > 0 ? 48 : openUpright ? 0 : 27,
    /** The widest a tab root's title may be beside `buttons` and the avatar: a wider one has iOS move
     * them into its "…" menu. A side bar takes the buttons; unfolded, the bar holds a switch too. */
    barTitleRoom: (buttons: number) => {
      if (unfolded) return columns.left.width;
      const grown = fontScale > 1 ? buttons * BAR.largeText : 0;
      const group = buttons > 0 ? BAR.glass + (buttons - 1) * BAR.nextButton + BAR.gap + grown : 0;
      const end = sideBar > 0 ? sideBar : BAR.margin + group;

      return width - BAR.margin - BAR.gap - BAR.glass - end;
    },
    /** Beside a side bar the timer is a bar item, the app draws the page action, and Search's field
     * floats (its scope stays up, Categories lead, the count sits inline). */
    barItems: sideBar > 0,
  };
}

export type WindowLayout = ReturnType<typeof windowLayout>;

/** The window rules for the current window. */
export function useWindowLayout() {
  const { fontScale } = useWindowDimensions();
  const { width, height } = useWindowSize();

  return windowLayout(width, height, useSideBar(), fontScale, I18nManager.isRTL);
}

const ZERO_INSETS: EdgeInsets = { top: 0, right: 0, bottom: 0, left: 0 };
const WindowAreaContext = createContext<{ insets: EdgeInsets; frame: Rect } | null>(null);
const InsetsContext = "SafeAreaInsetsContext" in SafeArea ? SafeArea.SafeAreaInsetsContext : null;

/** Hands the root provider's insets and frame, the window's, to every screen under it. */
export function WindowInsetsProvider({ children }: { children: ReactNode }) {
  const insets = SafeArea.useSafeAreaInsets();
  const frame = SafeArea.useSafeAreaFrame();
  const value = useMemo(() => ({ insets, frame }), [insets, frame]);

  return createElement(WindowAreaContext, { value }, children);
}

/** A full-screen modal's window, measured in it: UIKit stops laying out the views the modal covers,
 * so the root's frame keeps its size from before a fold until the modal closes. */
export function FullScreenWindow({ children }: { children: ReactNode }) {
  return createElement(
    SafeArea.SafeAreaProvider,
    null,
    createElement(WindowInsetsProvider, null, children)
  );
}

/** The window's safe area. A native tab's own provider changes as the tab bar minimises and stays
 * stale while off screen; reading `WindowAreaContext` first avoids subscribing to it. */
export const useWindowInsets: () => EdgeInsets = InsetsContext
  ? function useWindowInsets() {
      const area = use(WindowAreaContext);

      return area ? area.insets : (use(InsetsContext) ?? ZERO_INSETS);
    }
  : function useWindowInsets() {
      const nearest = SafeArea.useSafeAreaInsets();

      return use(WindowAreaContext)?.insets ?? nearest;
    };

/** The window's size, from the event that brings its insets: iOS's own size lands a render sooner. */
export function useWindowSize() {
  const dimensions = useWindowDimensions();
  const { width, height } = use(WindowAreaContext)?.frame ?? dimensions;

  return { width, height };
}

/** What content keeps clear for the side bar, on the screen's right; 0 on every other iPhone. */
export function useSideBar() {
  return useWindowInsets().right;
}

/** The side-bar rule for `Stack` screen options: `padded` clears the bar, and `edgeToEdge` runs a
 * screen under it, one that pads its own content or whose nested stack does. */
export const sideBarScreens = ({ barSide, sideBar }: WindowLayout) => ({
  padded: { contentStyle: barSide.padding(sideBar) },
  edgeToEdge: { contentStyle: barSide.padding(0) },
});

/** `sideBarScreens` for the current window. */
export const useSideBarScreens = () => sideBarScreens(useWindowLayout());
