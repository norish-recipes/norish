import type { TabScroll } from "@/lib/use-tab-scroll";
import type { FlashListRef } from "@shopify/flash-list";
import type { ReactElement, Ref } from "react";
import type { ScrollViewProps } from "react-native";
import type { AnimatedRef } from "react-native-reanimated";
import React, { createContext, use, useEffect, useLayoutEffect, useRef, useState } from "react";
import { View } from "react-native";
import Animated, {
  useAnimatedReaction,
  useAnimatedRef,
  useAnimatedStyle,
  useScrollOffset,
} from "react-native-reanimated";
import { Loader } from "@/components/loader";
import { TabListMarker } from "@/components/tab-list-marker";
import { SCROLLED_PAST } from "@/components/tab-root-header";
import { useHomeIndicator } from "@/lib/home-indicator";
import { closeOpenRow } from "@/lib/open-row";
import { useTabBarMinimised } from "@/lib/tab-accessory-placement";
import { tabListBottomInset } from "@/lib/tab-bar-placement";
import { useWindowLayout } from "@/lib/window-layout";
import { FlashList } from "@shopify/flash-list";
import { useIsFocused } from "expo-router";

import type { RecipeViewMode } from "@norish/shared/contracts/zod/device-preferences";

import { cellSpacing, libraryColumns } from "../utils/card-grid";
import { LOAD_MORE_FOOTER_HEIGHT, loadMoreFooterBox } from "../utils/load-more-footer";

/** The height of the page-coloured fade over a list's end: one height, or one at rest and one once scrolled. */
export type FadeHeight = number | { rest: number; scrolled: number };

type ScrollRefs = { animated: AnimatedRef<Animated.ScrollView>; marked: boolean };
const ScrollRefsContext = createContext<ScrollRefs | null>(null);

/** The list's scroll view: Reanimated's, so the tab's offset reads on the UI thread, and handed to the
 * tab bar directly, as FlashList wraps it in a View the marker would not see through. */
function TabScrollView({ ref, ...props }: ScrollViewProps & { ref?: Ref<Animated.ScrollView> }) {
  const refs = use(ScrollRefsContext);
  const attach = (node: Animated.ScrollView | null) => {
    refs?.animated(node);
    if (typeof ref === "function") ref(node);
    else if (ref) (ref as { current: Animated.ScrollView | null }).current = node;
  };
  const scroller = <Animated.ScrollView {...props} ref={attach} />;

  return refs?.marked ? <TabListMarker>{scroller}</TabListMarker> : scroller;
}

/** The load-more spinner centred between the last card and the accessory, expanded or inline. */
function LoadMoreFooter({ homeIndicator }: { homeIndicator: number }) {
  const minimised = useTabBarMinimised();

  return (
    <View style={{ height: LOAD_MORE_FOOTER_HEIGHT }}>
      {/* From the last card down to the accessory's top, over the end padding below the strip. */}
      <View className="absolute inset-x-0" style={loadMoreFooterBox(homeIndicator, minimised)}>
        <Loader centred />
      </View>
    </View>
  );
}

/**
 * The Library's cards in one recycling list for both views, so `header` keeps its state and only the
 * cards on screen are mounted; `empty` shows when there is no card. A deleted card plays its own
 * leave (`SwipeActions`), and the rest close the gap at once, as on web.
 */
export function CardList<Row>({
  rows,
  variant,
  header,
  empty,
  isFetchingNextPage = false,
  rowKey,
  renderCard,
  onEndReached,
  fadeHeight,
  insets = "never",
  scroll,
  query,
  bottomInset,
  underSideBar = false,
  testID,
}: {
  rows: Row[];
  variant: RecipeViewMode;
  header: ReactElement;
  empty?: ReactElement;
  /** Paging, for a list read in pages; a list read whole has none. */
  isFetchingNextPage?: boolean;
  rowKey: (row: Row) => string;
  /** The card in `variant`, the view its cell is drawn in. */
  renderCard: (row: Row, variant: RecipeViewMode) => ReactElement;
  onEndReached?: () => void;
  fadeHeight: FadeHeight;
  /** `automatic` for the tab's own list, under the bar whose title hides as it scrolls. */
  insets?: "automatic" | "never";
  /** The tab's scroll (`useTabScroll`): the offset the bar's title follows. */
  scroll: TabScroll;
  /** What the rows answer: a new one shows from the list's top. */
  query: unknown;
  /** Where the list ends, up from the bottom, in place of the tab bar's. */
  bottomInset?: number;
  /** The list runs on under the side bar its screen clears, its rows padded where they would end. */
  underSideBar?: boolean;
  testID?: string;
}) {
  const { offset, barBottom } = scroll;
  const homeIndicator = useHomeIndicator();
  const scrollRef = useAnimatedRef<Animated.ScrollView>();
  const scrolled = useScrollOffset(scrollRef);
  const [refs] = useState(() => ({ animated: scrollRef, marked: insets === "automatic" }));
  const fadeStyle = useAnimatedStyle(() => ({
    height:
      typeof fadeHeight === "number"
        ? fadeHeight
        : offset.value > SCROLLED_PAST
          ? fadeHeight.scrolled
          : fadeHeight.rest,
  }));
  const listRef = useRef<FlashListRef<Row>>(null);
  const layout = useWindowLayout();
  const { unfolded } = layout;
  const columns = libraryColumns(variant, unfolded);
  // The view and its columns switch a commit after FlashList drops its layouts, which it would
  // otherwise carry from grid to list, leaving gaps once a card was deleted.
  const [shown, setShown] = useState({ variant, columns });
  const isGrid = shown.variant === "grid";
  const focused = useIsFocused();
  const [shownQuery, setShownQuery] = useState(query);

  useAnimatedReaction(
    () => scrolled.value,
    (y) => scroll.scrolled.set(y)
  );

  useLayoutEffect(() => {
    if (shown.variant === variant && shown.columns === columns) return;
    listRef.current?.clearLayoutCacheOnUpdate();
    setShown({ variant, columns });
  }, [shown, variant, columns]);

  // A new query lands at rest, a no-op when the list is there already. The automatic inset rests
  // above 0, which a scroll reaches only with scrollToOverflowEnabled.
  useLayoutEffect(() => {
    if (shownQuery === query) return;
    setShownQuery(query);
    listRef.current?.scrollToOffset({
      offset: insets === "automatic" ? -barBottom : 0,
      animated: false,
    });
  }, [shownQuery, query, insets, barBottom]);

  // Leaving the screen, for another tab or a sheet over it, closes the open row.
  useEffect(() => {
    if (!focused) closeOpenRow();
  }, [focused]);

  return (
    // A touch that no row took closes the open one.
    <View className="flex-1" onTouchStart={() => closeOpenRow()}>
      <ScrollRefsContext value={refs}>
        <FlashList
          ref={listRef}
          ListEmptyComponent={empty}
          ListFooterComponent={
            isFetchingNextPage ? <LoadMoreFooter homeIndicator={homeIndicator} /> : undefined
          }
          ListHeaderComponent={header}
          contentContainerStyle={{
            paddingBottom: bottomInset ?? tabListBottomInset(homeIndicator),
            ...layout.barSide.padding(underSideBar ? layout.underSideBar : 0),
          }}
          contentInsetAdjustmentBehavior={insets}
          data={rows}
          keyExtractor={rowKey}
          // Its default keeps the old first card in place, so a new query lands part-way down.
          maintainVisibleContentPosition={{ disabled: true }}
          numColumns={shown.columns}
          renderItem={({ item, index }) => (
            // Keyed by the layout, so a toggle or a fold mounts fresh cards: a native card kept across
            // it could keep the other width, as a list-wide card overlapping its grid neighbour.
            <View
              key={`${shown.variant}:${shown.columns}`}
              className={isGrid ? "flex-1 flex-row pb-3" : "pb-3"}
              style={cellSpacing(index % shown.columns, shown.columns)}
            >
              {renderCard(item, shown.variant)}
            </View>
          )}
          renderScrollComponent={TabScrollView}
          scrollEventThrottle={16}
          scrollToOverflowEnabled
          style={{
            flex: 1,
            ...layout.barSide.margin(underSideBar ? -layout.sideBar : -layout.endBleed),
          }}
          testID={testID}
          onEndReached={onEndReached}
          onEndReachedThreshold={0.6}
          onScrollBeginDrag={() => closeOpenRow()}
        />
      </ScrollRefsContext>
      {/* Cards dissolve into the page colour before the tab bar. */}
      <Animated.View
        className="to-background from-background/0 absolute inset-x-0 bottom-0 bg-linear-to-b to-75%"
        pointerEvents="none"
        style={fadeStyle}
      />
    </View>
  );
}
