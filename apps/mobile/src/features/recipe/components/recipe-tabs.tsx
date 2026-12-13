import type { ReactNode } from "react";
import type { AnimatedRef, SharedValue } from "react-native-reanimated";
import React, { useState } from "react";
import { View } from "react-native";
import { GestureDetector, usePanGesture } from "react-native-gesture-handler";
import Animated, {
  useAnimatedStyle,
  useDerivedValue,
  useSharedValue,
} from "react-native-reanimated";
import { Segmented } from "@/components/segmented";
import { useText } from "@/lib/i18n/use-text";
import { useWindowLayout } from "@/lib/window-layout";

import type { RecipeTab, RecipeTabKey } from "@norish/shared-react/recipes";
import { usePageSectionContent, usePickedTab, useRecipeTabs } from "@norish/shared-react/recipes";

import type { TabSwipe } from "../hooks/use-tab-swipe";
import { useFullPageBack } from "../hooks/use-full-page-back";
import { keptLimit } from "../hooks/use-kept-tab-height";
import { panelOffset, useTabSwipe } from "../hooks/use-tab-swipe";
import { RecipeSection } from "./recipe-sections";
import { TabShownContext } from "./tab-shown";

/** Over how much scrolling the switch's ground fades in, solid once the switch sticks. */
const GROUND_FADE = 12;

/** The page the tabs sit in: its scroll view, what it keeps clear at its top (`header`) and its `end`,
 * its colour, and where the switch's column starts in it. */
export type TabPage = {
  scrollRef: AnimatedRef<Animated.ScrollView>;
  scrolled: SharedValue<number>;
  columnTop: SharedValue<number>;
  header: number;
  end: number;
  color: string;
};

/** Where a tab's panel is: in the page's flow, beside the one in flow while they slide, or not drawn. */
export type PanelPlace = "flow" | "beside" | "hidden";

// In flow it grows with the page, so a card pinned in it stays within what takes a touch.
const PLACES = { flow: "grow", beside: "absolute inset-x-0 top-0", hidden: "hidden" } as const;

/** One tab's panel, which a horizontal drag on it swipes unless it stands `apart`. */
function TabPanel({
  tab: { key },
  place,
  apart,
  swipe,
  children,
}: {
  tab: RecipeTab;
  place: PanelPlace;
  apart: boolean;
  swipe: TabSwipe;
  children: ReactNode;
}) {
  const { places, keptHeight, limits } = swipe;
  const pan = usePanGesture(swipe.panWhen(!apart));
  const style = useAnimatedStyle(() => {
    const { x, y } = panelOffset(key, places);

    return { transform: [{ translateX: x }, { translateY: y }] };
  });
  const limitStyle = useAnimatedStyle(() => ({ maxHeight: keptLimit(key, limits) }));

  return (
    <View
      accessibilityElementsHidden={place === "beside"}
      className={PLACES[place]}
      collapsable={false}
      testID={`recipe-panel-${key}`}
    >
      <GestureDetector gesture={pan}>
        <Animated.View className="grow flex-row" style={style}>
          <View
            ref={(view) => swipe.setContent(key, view)}
            className={apart ? "flex-1 gap-4" : "flex-1 gap-4 self-start"}
            collapsable={false}
            onLayout={({ nativeEvent: { layout } }) => swipe.setHeight(key, layout.height)}
          >
            {children}
          </View>
          {/* Takes no width, and holds the tab at the height kept for it. */}
          <Animated.View
            style={[{ height: place === "flow" && !apart ? keptHeight : 0 }, limitStyle]}
          />
        </Animated.View>
      </GestureDetector>
    </View>
  );
}

/** The page's tabs, less Ingredients when drawn `apart`; a panel mounts when first shown and stays.
 * `arrange` places the switch with its panels (null when none) and Ingredients, whose card `frame` wraps. */
export function RecipeTabs({
  shared,
  apart = false,
  page,
  frame,
  arrange,
}: {
  shared: boolean;
  apart?: boolean;
  page: TabPage;
  frame?: (ingredients: ReactNode) => ReactNode;
  arrange: (tabs: ReactNode, ingredients: ReactNode, place: PanelPlace) => ReactNode;
}) {
  const text = useText();
  const { tabSwitch, tabSwipe, pageMargin, barRoom, height } = useWindowLayout();
  const all = useRecipeTabs({ shared, content: usePageSectionContent() });
  const tabs = all.filter((tab) => !apart || tab.key !== "ingredients");
  // The pick spans every tab, so Ingredients picked closed is picked again after an unfold.
  const [picked, setPicked] = usePickedTab(all);
  const selected = tabs.some(({ key }) => key === picked) ? picked : tabs[0]?.key;
  const others = all.filter(({ key }) => key !== "ingredients");
  const { scrolled, columnTop, header, end, color } = page;
  const stick = tabSwitch.stick(header);
  // Unknown until laid out, and until then the switch is never past its place.
  const switchTop = useSharedValue(Infinity);
  const stuckAt = useDerivedValue(() => columnTop.get() + switchTop.get() - stick);
  const past = useDerivedValue(() => scrolled.get() - stuckAt.get());
  const swipe = useTabSwipe({
    keys: tabs.map(({ key }) => key),
    selected,
    ...tabSwipe,
    room: tabSwitch.tabLeast(header, end),
    scrolled,
    scrollRef: page.scrollRef,
    past,
    stuckAt,
    onSelect: setPicked,
  });
  const switchStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: Math.max(0, past.get()) }],
  }));
  const groundStyle = useAnimatedStyle(() => ({
    opacity: Math.min(Math.max(0, 1 + past.get() / GROUND_FADE), 1),
  }));
  const placeOf = (key: RecipeTabKey): PanelPlace =>
    key === selected || (apart && key === "ingredients")
      ? "flow"
      : key === swipe.neighbour
        ? "beside"
        : "hidden";
  // Every tab that has been shown; its panel stays mounted.
  const [visited, setVisited] = useState<readonly string[]>([]);
  const fresh = all.filter(({ key }) => placeOf(key) !== "hidden" && !visited.includes(key));

  useFullPageBack(tabs[0]?.key === selected);

  if (fresh.length > 0) setVisited([...visited, ...fresh.map(({ key }) => key)]);

  const cardsOf = ({ sections }: RecipeTab) =>
    sections.map((section) => <RecipeSection key={section.name} section={section} />);
  const panel = (tab: RecipeTab, around?: (cards: ReactNode) => ReactNode) => (
    <TabPanel
      key={tab.key}
      apart={apart && tab.key === "ingredients"}
      place={placeOf(tab.key)}
      swipe={swipe}
      tab={tab}
    >
      <TabShownContext value={placeOf(tab.key) !== "hidden"}>
        {visited.includes(tab.key) ? (around ? around(cardsOf(tab)) : cardsOf(tab)) : null}
      </TabShownContext>
    </TabPanel>
  );
  const ingredients = all.find(({ key }) => key === "ingredients");

  return arrange(
    others.length > 0 ? (
      <>
        {tabs.length > 1 ? (
          <Animated.View
            className="z-10"
            collapsable={false}
            style={switchStyle}
            onLayout={({ nativeEvent: { layout } }) => switchTop.set(layout.y)}
          >
            {/* The page's colour behind a stuck switch, up to the screen's top and, closed, its sides:
                a tab that slides away there goes behind it. */}
            <Animated.View
              className="absolute -bottom-2"
              style={[
                groundStyle,
                {
                  top: -stick - GROUND_FADE,
                  left: -pageMargin - (apart ? 0 : barRoom.left),
                  right: -pageMargin - (apart ? 0 : barRoom.right),
                  backgroundColor: color,
                },
              ]}
            />
            <Segmented
              segments={tabs.map(({ key }) => ({
                value: key,
                label: text(`recipes.detail.${key}`),
                testID: `recipe-tab-${key}`,
              }))}
              tabsLabel={text("recipes.detail.sections")}
              testID="recipe-tabs"
              value={selected}
              onChange={swipe.select}
            />
          </Animated.View>
        ) : null}
        {/* Unfolded the panels slide within their column, clear of the ingredients beside it, and as
            far down as the window, past the end of a column shorter than the tab sliding in. */}
        <View
          collapsable={false}
          style={
            apart
              ? {
                  flexGrow: 1,
                  overflow: "hidden",
                  marginHorizontal: -pageMargin,
                  paddingHorizontal: pageMargin,
                  marginBottom: -height,
                  paddingBottom: height,
                }
              : undefined
          }
        >
          <View collapsable={false}>{others.map((tab) => panel(tab))}</View>
        </View>
      </>
    ) : null,
    ingredients ? panel(ingredients, frame) : null,
    ingredients ? placeOf("ingredients") : "hidden"
  );
}
