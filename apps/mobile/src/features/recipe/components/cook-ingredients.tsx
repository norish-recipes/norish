import React from "react";
import { ScrollView, Text, View } from "react-native";
import { IngredientIconSlots } from "@/components/ingredient-icon";
import { useIntl } from "react-intl";

import { useLoadedPageRecipe, usePageIngredients } from "@norish/shared-react/recipes";
import { toggled } from "@norish/shared/lib/toggled";

import { ingredientRows } from "../utils/recipe-rows";
import { IngredientLines } from "./ingredient-lines";
import { OptionsMenu, ServingsControl } from "./ingredients-section";

/** The recipe's lines at the page's servings, large and tickable for this Cooking Session. */
export function CookIngredients({
  checked,
  onCheckedChange,
}: {
  checked: ReadonlySet<number>;
  onCheckedChange: (checked: ReadonlySet<number>) => void;
}) {
  const intl = useIntl();
  const recipe = useLoadedPageRecipe();
  const display = usePageIngredients();
  const toggle = (index: number) => onCheckedChange(toggled(checked, index));

  const rows = ingredientRows(display, recipe.systemUsed);

  return (
    <IngredientIconSlots rows={rows}>
      <ScrollView
        contentContainerClassName="px-5 pt-6 pb-48"
        showsVerticalScrollIndicator={false}
        testID="cook-ingredients"
      >
        <View className="mb-1.5 flex-row items-center justify-between gap-3">
          {/* A long translation or large text shrinks the title rather than push the controls off. */}
          <Text
            adjustsFontSizeToFit
            className="text-foreground shrink text-[28px] font-semibold tracking-[-0.6px]"
            minimumFontScale={0.7}
            numberOfLines={1}
          >
            {intl.formatMessage({ id: "recipes.cookMode.ingredients" })}
          </Text>
          <View className="shrink-0 flex-row items-center gap-1.5">
            {recipe.servings ? <ServingsControl /> : null}
            <OptionsMenu />
          </View>
        </View>
        <IngredientLines large checked={checked} rows={rows} onToggle={toggle} />
      </ScrollView>
    </IngredientIconSlots>
  );
}
