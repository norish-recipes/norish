import React, { useState } from "react";
import { Pressable, View } from "react-native";
import { AnimatedNumber } from "@/components/animated-number";
import { Ionicons } from "@/components/icon";
import { IconMenu } from "@/components/icon-menu";
import { IngredientIconSlots } from "@/components/ingredient-icon";
import { useServingsStepper } from "@/components/servings-stepper";
import { Stepper } from "@/components/stepper";
import { useCardActions } from "@/hooks/use-card-actions";
import { PILL_TEXT_SCALE } from "@/lib/text-scale";
import { useRouter } from "expo-router";
import { Button, useThemeColor } from "heroui-native";
import { useIntl } from "react-intl";

import { useRights } from "@norish/shared-react/reader";
import {
  formatServings,
  servingsDown,
  servingsUp,
  useAmountDisplayPreference,
  useLoadedPageRecipe,
  usePageIconOf,
  usePageIngredients,
  usePageServings,
  useRecipePageStore,
  useSystemConversion,
} from "@norish/shared-react/recipes";
import { toggled } from "@norish/shared/lib/toggled";

import { usePageRoutes } from "../hooks/use-page-routes";
import { ingredientRows } from "../utils/recipe-rows";
import { IngredientLines } from "./ingredient-lines";
import { SectionCard } from "./section-card";

/** The servings stepper; the number opens the Servings sheet. */
export function ServingsControl() {
  const intl = useIntl();
  const router = useRouter();
  const routes = usePageRoutes();
  const servings = usePageServings();
  const setServings = useRecipePageStore((state) => state.setServings);
  const stepper = useServingsStepper(servings);

  return (
    <Stepper
      {...stepper}
      testID="recipe-servings"
      onDecrement={() => setServings(servingsDown(servings))}
      onIncrement={() => setServings(servingsUp(servings))}
    >
      <Pressable
        accessibilityLabel={intl.formatMessage(
          { id: "recipes.detail.servingsCount" },
          { count: servings }
        )}
        accessibilityRole="button"
        className="min-w-8 items-center"
        // Padding would take the 44 pt track's height from the figure at large text sizes.
        hitSlop={{ top: 8, bottom: 8 }}
        testID="recipe-servings-value"
        onPress={() => router.push(routes.servings)}
      >
        <AnimatedNumber
          className="text-foreground text-base font-semibold"
          maxFontSizeMultiplier={PILL_TEXT_SCALE}
          value={formatServings(servings)}
        />
      </Pressable>
    </Stepper>
  );
}

/** Fractions or decimals, and the measurement system: what changes how the lines read. */
export function OptionsMenu() {
  const intl = useIntl();
  const { mode, toggleMode } = useAmountDisplayPreference();
  const conversion = useSystemConversion();

  return (
    <IconMenu
      icon="options-outline"
      items={[
        {
          key: "amount-mode",
          label: intl.formatMessage({
            id:
              mode === "fraction"
                ? "recipes.detail.switchToDecimal"
                : "recipes.detail.switchToFraction",
          }),
          systemImage: "plusminus",
          onPress: toggleMode,
        },
        ...(conversion.isAvailable
          ? conversion.options
              .filter((option) => option.withAI || option.system !== conversion.currentSystem)
              .map((option) => ({
                key: option.key,
                label: intl.formatMessage({ id: `recipes.convert.${option.labelKey}` }),
                systemImage: option.withAI ? "sparkles" : "arrow.left.arrow.right",
                onPress: () => conversion.convertTo(option),
              }))
          : []),
      ]}
      label={intl.formatMessage({ id: "recipes.detail.ingredientOptions" })}
      testID="recipe-ingredient-options"
    />
  );
}

/** The Ingredients card: servings, options, ticks, and Add to groceries. */
export function IngredientsSection() {
  const intl = useIntl();
  const actions = useCardActions();
  const recipe = useLoadedPageRecipe();
  const servings = usePageServings();
  const display = usePageIngredients();
  const { readOnly } = useRights().of(recipe);
  const iconOf = usePageIconOf();
  const [checked, setChecked] = useState<ReadonlySet<number>>(() => new Set());
  const [accentForeground] = useThemeColor(["accent-foreground"] as const);
  const rows = ingredientRows(display, recipe.systemUsed).map((row) =>
    row.kind === "line" ? { ...row, icon: iconOf(row.line) } : row
  );
  const toggle = (index: number) => setChecked(toggled(checked, index));

  if (rows.length === 0) return null;

  return (
    <IngredientIconSlots rows={rows}>
      <SectionCard
        right={
          <View className="flex-row items-center gap-1.5">
            {recipe.servings ? <ServingsControl /> : null}
            <OptionsMenu />
          </View>
        }
        testID="recipe-ingredients"
        title={intl.formatMessage({ id: "recipes.detail.ingredients" })}
      >
        <IngredientLines checked={checked} rows={rows} onToggle={toggle} />
        {readOnly ? null : (
          <Button
            className="mt-3 rounded-full"
            testID="recipe-add-to-groceries"
            variant="primary"
            onPress={() => actions.addToGroceries(recipe, servings)}
          >
            <Ionicons color={accentForeground} name="bag-outline" size={18} />
            <Button.Label maxFontSizeMultiplier={PILL_TEXT_SCALE}>
              {intl.formatMessage({ id: "recipes.detail.addToGroceries" })}
            </Button.Label>
          </Button>
        )}
      </SectionCard>
    </IngredientIconSlots>
  );
}
