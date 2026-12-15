import React, { useEffect, useRef, useState } from "react";
import { Text, View } from "react-native";
import { Card } from "@/components/card";
import { IngredientIcon, IngredientIconSlots } from "@/components/ingredient-icon";
import { FitSheet } from "@/components/sheet";
import { closeSheet } from "@/lib/after-sheet";
import { successNotification } from "@/lib/haptics";
import { useIntl } from "react-intl";

import { useIngredientIcons } from "@norish/shared-react/ingredients";
import { foodDisplayName } from "@norish/shared/lib/ingredient-names";
import { isHoldablePantryAmount } from "@norish/shared/lib/pantry";

import { StockFields } from "../components/stock-fields";
import { useAfterKeyboard } from "../hooks/use-after-keyboard";
import { pantryEntry } from "../utils/pantry-add-requests";

/** A food's amount, unit and Expiry Date over the Add sheet: before it is on the "to add" list, or
 * while it is. Done hands them to the list; only the Add sheet's Add saves. */
export function PantryEntryScreen() {
  const intl = useIntl();
  const afterKeyboard = useAfterKeyboard();
  const [request] = useState(pantryEntry.take);
  const [stock, setStock] = useState(request?.step.initial);
  // The sheet stays up until the keyboard is down, so a second Done would add the food again.
  const doneRef = useRef(false);
  const food = request?.step.food;
  const foodId = food && typeof food !== "string" ? food.ingredientId : null;

  useIngredientIcons(foodId ? [foodId] : []);
  // A relaunch restores the route without the request that opened it.
  useEffect(() => {
    if (!request) closeSheet();
  }, [request]);

  if (!request || !food || !stock) return null;
  const name = foodDisplayName(food, intl.locale);
  const done = () => {
    if (doneRef.current || !request.finish(stock)) return;
    doneRef.current = true;
    successNotification();
    afterKeyboard(closeSheet);
  };

  return (
    <FitSheet
      confirm={{
        label: intl.formatMessage({ id: "common.actions.done" }),
        disabled: !isHoldablePantryAmount(stock.amount),
        onPress: done,
      }}
      name="pantry-entry-step"
      title={name}
    >
      <Card>
        <IngredientIconSlots rows={[{ foodId }]}>
          <View className="min-h-14 flex-row items-center gap-3 px-4 py-2">
            <IngredientIcon ingredientId={foodId} />
            <View className="min-w-0 flex-1">
              <Text className="text-foreground text-base">{name}</Text>
              {request.detail ? <Text className="text-muted text-sm">{request.detail}</Text> : null}
            </View>
          </View>
        </IngredientIconSlots>
      </Card>
      <StockFields
        stock={stock}
        onChange={(given) => setStock((held) => held && { ...held, ...given })}
      />
    </FitSheet>
  );
}
