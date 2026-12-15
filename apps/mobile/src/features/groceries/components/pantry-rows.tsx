import React from "react";
import { Pressable, Text, View } from "react-native";
import { EmptyCard } from "@/components/empty-card";
import { FoldColumns } from "@/components/fold-columns";
import { Ionicons } from "@/components/icon";
import { useOnSheet } from "@/components/on-sheet";
import { useAccentTextColor } from "@/hooks/use-accent-text-color";
import { useWindowLayout } from "@/lib/window-layout";
import { Skeleton, useThemeColor } from "heroui-native";
import { useIntl } from "react-intl";

import type { PickedFood } from "@norish/shared-react/groceries";
import type { PantryIngredientDto, PantrySuggestionDto } from "@norish/shared/contracts";
import { ingredientDisplayName } from "@norish/shared/lib/ingredient-names";

import type { PantryCardFood, PantryRow } from "../utils/pantry-rows";
import { FoodTile, FoodTileRow } from "./food-tile";
import { SkeletonCard } from "./groceries-states";
import { PantryCard } from "./pantry-card";

/** What a row of the Pantry can do. */
export type PantryActions = {
  open: (item: PantryIngredientDto, restock?: boolean) => void;
  putOnTheList: (item: PantryIngredientDto) => void;
  /** Opens the Add sheet with a suggested food: on its list, or with `step` at its entry step. */
  add: (food: PickedFood, step: boolean) => void;
  /** Folds "From your recipes" away when it is `open`, else opens it. */
  fold: (open: boolean) => void;
  showMore: () => void;
};

/** The note rows' test ids and messages. */
const NOTES = {
  empty: { testID: "pantry-empty", messageId: "groceries.pantry.empty", icon: "archive-outline" },
  noMatch: {
    testID: "pantry-no-match",
    messageId: "common.status.noResults",
    icon: "search-outline",
  },
} as const;

const SECTION_LABEL = "text-muted text-xs font-semibold tracking-[0.6px] uppercase";

/** `columns` places of a card row, an empty one holding its width. It grows to the height of its
 * half of an unfolded Duo, so the cards on both are as tall. */
function Cards({
  columns,
  render,
}: {
  columns: number;
  render: (index: number) => React.ReactNode;
}) {
  return (
    <View className="grow flex-row gap-3">
      {Array.from({ length: columns }, (_, index) => (
        <View key={index} className="flex-1">
          {render(index)}
        </View>
      ))}
    </View>
  );
}

/** One row of food cards, `columns` of them on each half of an unfolded Duo. */
function CardsRow({
  foods,
  columns,
  actions,
}: {
  foods: readonly PantryCardFood[];
  columns: number;
  actions: PantryActions;
}) {
  const half = (from: number) => (
    <Cards
      columns={columns}
      render={(index) => {
        const card = foods[from + index];

        return card ? (
          <PantryCard
            food={card.food}
            onList={card.onList}
            onOpen={actions.open}
            onPut={actions.putOnTheList}
          />
        ) : null;
      }}
    />
  );

  return (
    <View className="px-5 pb-3">
      <FoldColumns left={half(0)} right={foods.length > columns ? half(columns) : null} />
    </View>
  );
}

/** One row of "From your recipes" tiles, `columns` of them on each half of an unfolded Duo. */
function TilesRow({
  foods,
  columns,
  actions,
}: {
  foods: readonly PantrySuggestionDto[];
  columns: number;
  actions: PantryActions;
}) {
  const intl = useIntl();
  const half = (from: number) => (
    <FoodTileRow
      columns={columns}
      foods={foods.slice(from, from + columns)}
      render={({ ingredientId, name, localeNames, recipeCount }) => {
        const food = { ingredientId, name, localeNames };

        return (
          <FoodTile
            detail={intl.formatMessage(
              { id: "groceries.pantry.inRecipes" },
              { count: recipeCount }
            )}
            ingredientId={ingredientId}
            name={ingredientDisplayName(food, intl.locale)}
            testID={`pantry-suggestion-${ingredientId}`}
            onOpen={() => actions.add(food, true)}
            onToggle={() => actions.add(food, false)}
          />
        );
      }}
    />
  );

  return (
    <View className="px-5 pb-2">
      <FoldColumns left={half(0)} right={foods.length > columns ? half(columns) : null} />
    </View>
  );
}

/** One row of the Pantry's flat list. */
export function PantryRowView({ row, actions }: { row: PantryRow; actions: PantryActions }) {
  const intl = useIntl();
  const [muted] = useThemeColor(["muted"] as const);

  switch (row.type) {
    case "foods":
      return <CardsRow actions={actions} columns={row.columns} foods={row.foods} />;
    case "note": {
      const note = NOTES[row.text];

      return (
        <EmptyCard
          icon={note.icon}
          placement="screen"
          testID={note.testID}
          title={intl.formatMessage({ id: note.messageId })}
        />
      );
    }
    case "suggestions":
      return (
        <View className="px-7 pt-[18px] pb-2">
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ expanded: row.open }}
            className="flex-row items-center gap-1.5 self-start"
            testID="pantry-suggestions"
            onPress={() => actions.fold(row.open)}
          >
            <Ionicons
              color={muted}
              name={row.open ? "chevron-down" : "chevron-forward"}
              size={14}
            />
            <Text className={SECTION_LABEL}>
              {intl.formatMessage({ id: "groceries.pantry.fromYourRecipes" })}
            </Text>
          </Pressable>
          {row.open ? (
            <Text className="text-muted pt-1 text-sm">
              {intl.formatMessage({ id: "groceries.pantry.fromYourRecipesHint" })}
            </Text>
          ) : null}
        </View>
      );
    case "tiles":
      return <TilesRow actions={actions} columns={row.columns} foods={row.foods} />;
    case "more":
      return <ShowMore onPress={actions.showMore} />;
  }
}

/** "From your recipes"' Show more, under the suggestions it hides. */
export function ShowMore({ onPress }: { onPress: () => void }) {
  const intl = useIntl();
  const accentText = useAccentTextColor();
  const inset = useOnSheet() ? "px-2" : "px-7";

  return (
    <Pressable
      accessibilityRole="button"
      className={`${inset} pt-3`}
      testID="pantry-show-more"
      onPress={onPress}
    >
      <Text className="text-sm font-medium" style={{ color: accentText }}>
        {intl.formatMessage({ id: "groceries.pantry.showMore" })}
      </Text>
    </Pressable>
  );
}

/** What the Pantry looks like while it loads: rows of cards, in the real shell. */
export function PantrySkeleton() {
  const { unfolded } = useWindowLayout();
  const half = <Cards columns={2} render={() => <Skeleton className="h-[146px] rounded-3xl" />} />;

  return (
    <View className="gap-3 px-5">
      {[0, 1, 2].map((row) => (
        <View key={row}>
          <FoldColumns left={half} right={unfolded ? half : null} />
        </View>
      ))}
    </View>
  );
}

/** A card of food rows still to come, on a sheet's fill there. */
export function FoodRowsSkeleton({ rows, testID }: { rows: number; testID?: string }) {
  const onSheet = useOnSheet();

  return (
    <View className={onSheet ? "" : "px-5"} testID={testID}>
      <SkeletonCard
        className={onSheet ? "bg-sand" : "bg-surface"}
        rowClassName="h-[52px] gap-3 px-3.5"
        rows={rows}
      >
        <Skeleton className="size-7 rounded-full" />
        <Skeleton className="h-5 w-36 rounded-md" />
      </SkeletonCard>
    </View>
  );
}
