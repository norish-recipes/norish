import React from "react";
import { Pressable, Text, View } from "react-native";
import { IconButton } from "@/components/icon-button";
import { IngredientIcon } from "@/components/ingredient-icon";
import { useOnSheet } from "@/components/on-sheet";
import { useLargeText } from "@/hooks/use-large-text";
import { usePantryStockText } from "@/hooks/use-pantry-stock-text";
import { useIntl } from "react-intl";

import { chunk } from "@norish/shared/lib/group-by";

import { tileColumns } from "../utils/pantry-rows";

/** A food to add: the tile opens its step, its + or check puts it on or takes it off the list.
 * Without `onToggle` it is one choice of several, outlined where `added`. */
export function FoodTile({
  ingredientId,
  name,
  detail,
  added = false,
  testID,
  onOpen,
  onToggle,
}: {
  ingredientId: string | null;
  name: string;
  detail: string;
  added?: boolean;
  /** The tile's; its + is `<testID>-add`. */
  testID: string;
  onOpen: () => void;
  onToggle?: () => void;
}) {
  const intl = useIntl();
  const { spoken } = usePantryStockText();
  const onSheet = useOnSheet();
  const text = (id: string) => intl.formatMessage({ id: `groceries.pantry.${id}` }, { name });

  return (
    <View
      className={`flex-1 rounded-[22px] ${onSheet ? "bg-sand border-stroke border-[0.5px]" : "bg-surface"} ${!onToggle && added ? "border-accent border-2" : ""}`}
    >
      <Pressable
        accessibilityLabel={onToggle ? spoken(text("addFoodWith"), detail) : spoken(name, detail)}
        accessibilityRole="button"
        accessibilityState={onToggle ? undefined : { selected: added }}
        className="min-h-28 grow items-center px-2 pt-4 pb-3"
        testID={testID}
        onPress={onOpen}
      >
        {/* Held at the icon's height, so a food without one lines its name up with the others. */}
        <View className="h-9 justify-center">
          <IngredientIcon ingredientId={ingredientId} size={36} />
        </View>
        <Text className="text-foreground pt-1.5 text-center text-sm font-semibold">{name}</Text>
        {detail ? <Text className="text-muted text-center text-xs">{detail}</Text> : null}
      </Pressable>
      {/* A button of its own over the tile, so a screen reader reaches it by itself. */}
      {onToggle ? (
        <View className="absolute top-1.5 right-1.5">
          <IconButton
            small
            icon={added ? "checkmark" : "add"}
            label={text(added ? "dontAdd" : "addFood")}
            testID={`${testID}-add`}
            tone="accent"
            onPress={onToggle}
          />
        </View>
      ) : null}
    </View>
  );
}

/** One row of `columns` tiles, an empty place holding its width. */
export function FoodTileRow<T>({
  foods,
  columns,
  render,
}: {
  foods: readonly T[];
  columns: number;
  render: (food: T) => React.ReactNode;
}) {
  return (
    <View className="grow flex-row gap-2">
      {Array.from({ length: columns }, (_, index) => {
        const food = foods[index];

        return (
          <View key={index} className="flex-1">
            {food === undefined ? null : render(food)}
          </View>
        );
      })}
    </View>
  );
}

/** Tiles in as many rows as they need. */
export function FoodTiles<T extends { key: string }>({
  foods,
  render,
}: {
  foods: readonly T[];
  render: (food: T) => React.ReactNode;
}) {
  const columns = tileColumns(useLargeText());

  return (
    <View className="gap-2">
      {chunk(foods, columns).map((row) => (
        <FoodTileRow
          key={row.map((food) => food.key).join(" ")}
          columns={columns}
          foods={row}
          render={render}
        />
      ))}
    </View>
  );
}
