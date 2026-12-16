import React from "react";
import { Pressable, Text, View } from "react-native";
import { IconButton } from "@/components/icon-button";
import { IngredientIcon } from "@/components/ingredient-icon";
import { OnTheListChip } from "@/components/on-the-list-chip";
import { PillButton } from "@/components/pill-button";
import { EXPIRY_TONE_CLASS, usePantryStockText } from "@/hooks/use-pantry-stock-text";
import { useIntl } from "react-intl";

import type { PantryIngredientDto } from "@norish/shared/contracts";
import type { PantryFood } from "@norish/shared/lib/pantry";
import { useSpellingRules } from "@norish/shared-react/config";
import { ingredientDisplayName } from "@norish/shared/lib/ingredient-names";
import { opensPantryFood } from "@norish/shared/lib/pantry";

/** One kept food: its soonest entry and how many more. The whole card opens it, where it can open. */
export function PantryCard({
  food,
  onList,
  onOpen,
  onPut,
}: {
  food: PantryFood;
  onList: boolean;
  onOpen: (entry: PantryIngredientDto, restock?: boolean) => void;
  onPut: (entry: PantryIngredientDto) => void;
}) {
  const intl = useIntl();
  const rules = useSpellingRules();
  const { card, spoken } = usePantryStockText();
  const { stock, expiry, label } = card(food);
  const first = food.entries[0]!;
  const { runOut } = first;
  const open = opensPantryFood(food, rules) ? () => onOpen(first) : undefined;
  const name = ingredientDisplayName(first, intl.locale);
  const text = (id: string) => intl.formatMessage({ id: `groceries.pantry.${id}` });

  return (
    // Not one element for a screen reader: the food and each of its buttons are reached by themselves.
    <Pressable
      accessible={false}
      className={`min-h-[146px] flex-1 rounded-3xl p-3.5 ${runOut ? "bg-sand" : "bg-surface"}`}
      disabled={!open}
      onPress={open}
    >
      <View className="min-h-10 flex-row items-start justify-between gap-2">
        <IngredientIcon ingredientId={first.ingredientId || null} />
        {/* Gives way beside the icon, so a long chip is cut inside the card. */}
        <View className="ml-auto shrink">
          {onList ? (
            <OnTheListChip />
          ) : (
            <IconButton
              icon="cart-outline"
              label={spoken(text("putOnTheList"), name)}
              testID={`pantry-put-${first.id}`}
              onPress={() => onPut(first)}
            />
          )}
        </View>
      </View>
      <View
        accessible
        accessibilityLabel={label}
        accessibilityRole={open ? "button" : undefined}
        className="grow pt-2"
        testID={`pantry-food-${first.id}`}
        onAccessibilityTap={open}
      >
        <Text className={`text-base font-semibold ${runOut ? "text-muted" : "text-foreground"}`}>
          {name}
        </Text>
        {stock ? <Text className="text-muted text-sm">{stock}</Text> : null}
        {expiry && !runOut ? (
          <Text className={`mt-auto pt-2 text-sm ${EXPIRY_TONE_CLASS[expiry.tone]}`}>
            {expiry.text}
          </Text>
        ) : null}
      </View>
      {runOut ? (
        // Beside the words the pill hugs its label; wrapped under them it takes the card's width. The
        // row reaches into the card's padding, so the pill's slop to 44 pt is inside it.
        <View className="-mb-2 flex-row flex-wrap items-center gap-1 pt-2 pb-2">
          <Text className="text-muted grow-999 text-sm font-semibold">{text("runOut")}</Text>
          <PillButton
            centred
            compact
            accessibilityLabel={spoken(text("restock"), name)}
            className="grow"
            hitSlop={{ top: 5, bottom: 5 }}
            label={text("restock")}
            testID={`pantry-restock-${first.id}`}
            tone="link"
            onPress={() => onOpen(first, true)}
          />
        </View>
      ) : null}
    </Pressable>
  );
}
