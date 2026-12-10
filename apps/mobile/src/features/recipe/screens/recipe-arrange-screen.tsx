import type { Drop } from "@/components/drag-list/drag-list";
import type { Edge } from "@/lib/card-edges";
import React, { useEffect, useEffectEvent } from "react";
import { Text, View } from "react-native";
import { ItemSlice } from "@/components/card-slice";
import { DragGrip } from "@/components/drag-list/drag-grip";
import { DragList } from "@/components/drag-list/drag-list";
import { HintButton } from "@/components/hint-button";
import { SectionLabel } from "@/components/section-label";
import { Segmented } from "@/components/segmented";
import { useSheetScrollEnd } from "@/components/sheet";
import { Switch } from "@/components/switch";
import { edgeAt } from "@/lib/card-edges";
import { DISPLAY_TEXT_SCALE } from "@/lib/text-scale";
import { useIsFocused, useRouter } from "expo-router";
import { useIntl } from "react-intl";

import type { RecipeSection } from "@norish/shared/contracts/zod/device-preferences";
import { useArrangeDraft } from "@norish/shared-react/reader";
import { RECIPE_PAGE_COLORS } from "@norish/shared/contracts/zod/device-preferences";

import { RecipeSheetGate } from "../components/recipe-sheet-gate";

type Item = { section: RecipeSection; hidden: boolean; edge: Edge };

/** A section's row of the list's card: its grip, name and switch; a hidden section keeps its place
 * with its grip and name dimmed and its switch off. */
function ArrangeRow({
  section,
  hidden,
  edge,
  onShow,
}: Item & { onShow: (shown: boolean) => void }) {
  const intl = useIntl();
  const name = intl.formatMessage({ id: `recipes.arrange.sections.${section}` });
  const dim = hidden ? "opacity-60" : "opacity-100";

  return (
    <ItemSlice edge={edge} size="sheet">
      <View
        className="min-h-12 flex-row items-center gap-1 py-1 pr-4 pl-2"
        testID={`arrange-row-${section}`}
      >
        <View className={dim} collapsable={false}>
          <DragGrip
            label={intl.formatMessage({ id: "recipes.arrange.drag" }, { name })}
            testID={`arrange-grip-${section}`}
          />
        </View>
        <Text
          className={`text-foreground flex-1 text-base ${dim}`}
          maxFontSizeMultiplier={DISPLAY_TEXT_SCALE}
          numberOfLines={2}
        >
          {name}
        </Text>
        {section === "rating" ? (
          <HintButton
            hint={intl.formatMessage({ id: "recipes.arrange.ratingHint" })}
            testID="arrange-rating-hint"
            title={intl.formatMessage({ id: "recipes.arrange.ratingHintLabel" })}
          />
        ) : null}
        <Switch
          accessibilityLabel={intl.formatMessage({ id: "recipes.arrange.show" }, { name })}
          isSelected={!hidden}
          testID={`arrange-show-${section}`}
          onSelectedChange={onShow}
        />
      </View>
    </ItemSlice>
  );
}

/** Arrange page: the sections' order and visibility and the page colour, as a draft the page behind
 * follows. Save writes it; closing the sheet drops it. */
export function RecipeArrangeScreen() {
  const sheetEnd = useSheetScrollEnd();
  const intl = useIntl();
  const router = useRouter();
  const focused = useIsFocused();
  const arrange = useArrangeDraft("phone");
  const begin = useEffectEvent(arrange.begin);
  const cancel = useEffectEvent(arrange.cancel);
  const sections = arrange.columns.flat();
  const rows = sections.map((section, index) => ({
    kind: "item" as const,
    key: section,
    value: {
      section,
      hidden: arrange.hiddenItems.includes(section),
      edge: edgeAt(index, sections.length),
    },
  }));

  // A screen pushed over the sheet drops the draft too; coming back begins it again. It begins
  // only from the stored choices, never the defaults read before they load.
  useEffect(() => {
    if (!focused || !arrange.loaded) return;
    begin();

    return () => cancel();
  }, [focused, arrange.loaded]);

  // The row's place among the rows as they land is its place in the one list.
  const drop = ({ item, rows: landed }: Drop<never, Item>) => {
    arrange.moveTo(
      item.section,
      0,
      landed.findIndex((row) => row.key === item.section)
    );

    return true;
  };

  return (
    <RecipeSheetGate
      actions={{
        confirm: {
          label: intl.formatMessage({ id: "common.actions.save" }),
          // A refused Save keeps the sheet and its draft; the app's error toast says why.
          onPress: async () => {
            if (await arrange.save()) router.back();
          },
        },
        secondary: [
          {
            label: intl.formatMessage({ id: "recipes.arrange.reset" }),
            symbol: "arrow.counterclockwise",
            onPress: arrange.reset,
          },
        ],
      }}
      name="recipe-arrange"
      title={intl.formatMessage({ id: "recipes.actions.arrangePage" })}
    >
      <DragList
        ListFooterComponent={
          <View className="gap-2 px-4 pt-4">
            <SectionLabel>
              {intl.formatMessage({ id: "recipes.arrange.pageColor.label" })}
            </SectionLabel>
            <Segmented
              segments={RECIPE_PAGE_COLORS.map((color) => ({
                value: color,
                label: intl.formatMessage({ id: `recipes.arrange.pageColor.${color}` }),
                testID: `arrange-color-${color}`,
              }))}
              testID="arrange-color"
              value={arrange.recipePageColor}
              onChange={arrange.setColor}
            />
          </View>
        }
        className="flex-1"
        contentContainerStyle={sheetEnd}
        contentInsetAdjustmentBehavior="never"
        renderHeading={() => null}
        renderItem={(item) => (
          <ArrangeRow {...item} onShow={(shown) => arrange.setShown(item.section, shown)} />
        )}
        rows={rows}
        testID="arrange-list"
        onDrop={drop}
      />
    </RecipeSheetGate>
  );
}
