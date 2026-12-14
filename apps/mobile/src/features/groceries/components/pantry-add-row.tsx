import React from "react";
import { View } from "react-native";
import { CardSlice } from "@/components/card-slice";
import { Ionicons } from "@/components/icon";
import { IconButton } from "@/components/icon-button";
import { useAccentTextColor } from "@/hooks/use-accent-text-color";
import { useIntl } from "react-intl";

import type { PickedFood } from "@norish/shared-react/groceries";

import type { PantryAddRow } from "../utils/pantry-add-rows";
import { FoodRow } from "./pantry-rows";

/** One row of the Add to pantry sheet: a food already kept, or one a tap on its + keeps. */
export function PantryAddRowView({
  row,
  onKeep,
}: {
  row: PantryAddRow;
  onKeep: (food: PickedFood) => void;
}) {
  const intl = useIntl();
  const accentText = useAccentTextColor();
  const { keeps } = row;
  const subline = () => {
    if (!keeps) return intl.formatMessage({ id: "groceries.pantry.alreadyKept" });
    if (row.recipeCount === null) return undefined;

    return intl.formatMessage({ id: "groceries.pantry.inRecipes" }, { count: row.recipeCount });
  };

  return (
    <CardSlice edge={row.edge}>
      <FoodRow
        end={
          keeps ? (
            <IconButton
              icon="add"
              label={intl.formatMessage({ id: "groceries.pantry.addFood" }, { name: row.name })}
              testID={row.testIDs.button}
              tone="accent"
              onPress={() => onKeep(keeps)}
            />
          ) : (
            <View className="size-10 items-center justify-center">
              <Ionicons color={accentText} name="checkmark" size={20} />
            </View>
          )
        }
        ingredientId={row.foodId}
        name={row.name}
        subline={subline()}
        testID={row.testIDs.row}
        onPress={keeps ? () => onKeep(keeps) : undefined}
      />
    </CardSlice>
  );
}
