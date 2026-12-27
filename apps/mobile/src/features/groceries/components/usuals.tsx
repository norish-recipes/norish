import React from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import { Card, CardRow } from "@/components/card";
import { Ionicons } from "@/components/icon";
import { IconButton } from "@/components/icon-button";
import { IngredientIcon, IngredientIconSlots } from "@/components/ingredient-icon";
import { OnTheListChip } from "@/components/on-the-list-chip";
import { useTokenColor } from "@/hooks/use-token-color";
import { useText } from "@/lib/i18n/use-text";
import { useIntl } from "react-intl";

import type { Usual } from "@norish/shared-react/groceries";
import { useNamedFoodIcons } from "@norish/shared-react/ingredients";

const CHIP =
  "bg-sand border-stroke min-h-9 flex-row items-center justify-center border-[0.5px] rounded-full";
/** A chip is 36 pt tall, and reaches 44. */
const REACH = { top: 4, bottom: 4 };

/** The usuals in one scrolling row, ending in the button that lists them all. */
export function UsualsRow({
  usuals,
  onAdd,
  onShowAll,
}: {
  usuals: readonly Usual[];
  onAdd: (name: string) => void;
  onShowAll: () => void;
}) {
  const intl = useIntl();
  const text = useText();
  const foreground = useTokenColor("foreground");
  const foods = useNamedFoodIcons(usuals.map(({ name }) => name));

  return (
    <View className="flex-row items-center gap-2">
      <ScrollView
        horizontal
        className="flex-1"
        contentContainerClassName="gap-2"
        keyboardShouldPersistTaps="always"
        showsHorizontalScrollIndicator={false}
      >
        {usuals.map(({ name }) => (
          <Pressable
            key={name}
            accessibilityLabel={intl.formatMessage({ id: "groceries.usuals.add" }, { name })}
            accessibilityRole="button"
            className={`${CHIP} gap-1.5 px-3`}
            hitSlop={REACH}
            testID={`usual-${name}`}
            onPress={() => onAdd(name)}
          >
            <IngredientIcon ingredientId={foods.get(name)} size={20} />
            <Text className="text-foreground text-[15px] font-medium">{name}</Text>
          </Pressable>
        ))}
      </ScrollView>
      <Pressable
        accessibilityLabel={text("groceries.usuals.showAll")}
        accessibilityRole="button"
        className={`${CHIP} w-11`}
        hitSlop={REACH}
        testID="usuals-all"
        onPress={onShowAll}
      >
        <Ionicons color={foreground} name="list" size={18} />
      </Pressable>
    </View>
  );
}

/** Every usual as a row; one tapped says it is in groceries. */
export function UsualsList({
  usuals,
  onAdd,
}: {
  usuals: readonly Usual[];
  onAdd: (name: string) => void;
}) {
  const intl = useIntl();
  const foods = useNamedFoodIcons(usuals.map(({ name }) => name));

  return (
    <IngredientIconSlots rows={usuals.map(({ name }) => ({ foodId: foods.get(name) }))}>
      <Card>
        {usuals.map(({ name, onList }, index) => (
          <CardRow
            key={name}
            first={index === 0}
            label={name}
            media={<IngredientIcon ingredientId={foods.get(name)} />}
            testID={`usual-row-${name}`}
          >
            {onList ? (
              <OnTheListChip />
            ) : (
              <IconButton
                icon="add"
                label={intl.formatMessage({ id: "groceries.usuals.add" }, { name })}
                testID={`usual-add-${name}`}
                onPress={() => onAdd(name)}
              />
            )}
          </CardRow>
        ))}
      </Card>
    </IngredientIconSlots>
  );
}
