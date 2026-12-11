import React from "react";
import { ScrollView, Text, View } from "react-native";
import { IngredientIconSlots } from "@/components/ingredient-icon";
import { useIntl } from "react-intl";

import type { ResolvedCookingModeStep } from "@norish/shared-react/recipes";
import { useLoadedPageRecipe, usePageIngredients } from "@norish/shared-react/recipes";
import { toggled } from "@norish/shared/lib/toggled";

import { ingredientRows, lineTick, stepIngredientRows } from "../utils/recipe-rows";
import { IngredientLines } from "./ingredient-lines";
import { OptionsMenu, ServingsControl } from "./ingredients-section";

/** The recipe's lines at the page's servings, large and tickable for this Cooking Session; with
 * `step`, only the lines its current step uses at its share, and nothing when it uses none. */
export function CookIngredients({
  checked,
  onCheckedChange,
  step,
  top = 24,
  columns = false,
}: {
  checked: ReadonlySet<string>;
  onCheckedChange: (checked: ReadonlySet<string>) => void;
  step?: { steps: readonly ResolvedCookingModeStep[]; current: number };
  /** The space above the title. */
  top?: number;
  /** The lines in two columns, for a wide pane. */
  columns?: boolean;
}) {
  const intl = useIntl();
  const recipe = useLoadedPageRecipe();
  const display = usePageIngredients();

  const all = ingredientRows(display, recipe.systemUsed);
  const rows = step
    ? stepIngredientRows(all, step.steps, step.current)
    : all.map((row) => (row.kind === "line" ? { ...row, tick: lineTick(row.index) } : row));
  const ticks = new Map(
    rows.flatMap((row) => (row.kind === "line" ? [[row.index, row.tick]] : []))
  );
  const shown = new Set([...ticks].filter(([, tick]) => checked.has(tick)).map(([index]) => index));
  const toggle = (index: number) => onCheckedChange(toggled(checked, ticks.get(index)!));

  if (step && rows.length === 0) return null;

  return (
    <IngredientIconSlots rows={rows}>
      <ScrollView
        contentContainerClassName="px-5 pb-48"
        contentContainerStyle={{ paddingTop: top }}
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
        <IngredientLines large checked={shown} columns={columns} rows={rows} onToggle={toggle} />
      </ScrollView>
    </IngredientIconSlots>
  );
}
