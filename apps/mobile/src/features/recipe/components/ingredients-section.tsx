import React, { useState } from "react";
import { Pressable, Text, useWindowDimensions, View } from "react-native";
import Animated from "react-native-reanimated";
import { AnimatedNumber } from "@/components/animated-number";
import { Ionicons } from "@/components/icon";
import { IconMenu } from "@/components/icon-menu";
import { IngredientIcon, IngredientIconSlots } from "@/components/ingredient-icon";
import { useServingsStepper } from "@/components/servings-stepper";
import { Stepper } from "@/components/stepper";
import { Tick } from "@/components/tick";
import { useCardActions } from "@/hooks/use-card-actions";
import { lightImpact } from "@/lib/haptics";
import { useFadeTo } from "@/lib/motion/fade-to";
import { plainText } from "@/lib/plain-text";
import { ACCESSIBILITY_TEXT_SCALE, PILL_TEXT_SCALE } from "@/lib/text-scale";
import { useRouter } from "expo-router";
import { Button, useThemeColor } from "heroui-native";
import { useIntl } from "react-intl";

import { useLoadedSpellingRules } from "@norish/shared-react/config";
import { useRights } from "@norish/shared-react/reader";
import {
  formatServings,
  nameAndNote,
  servingsDown,
  servingsUp,
  useAmountDisplayPreference,
  useLoadedPageRecipe,
  usePageIconOf,
  usePageIngredients,
  usePageServings,
  useRecipePageStore,
  useSystemConversion,
  useUnitFormatter,
} from "@norish/shared-react/recipes";
import { formatLineAmount, pluralAmount } from "@norish/shared/lib/format-amount";
import { sizeOfLine } from "@norish/shared/lib/spelling-keys";

import { usePageRoutes } from "../hooks/use-page-routes";
import { ingredientRows } from "../utils/recipe-rows";
import { InlineMarkdown } from "./inline-markdown";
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

/** One ingredient line that ticks: the name first, a closing parenthetical muted beneath it, and
 * the amount at the row's end; `large` is cook mode's, read from across the counter. */
export function Line({
  index,
  amount,
  unit,
  size,
  name,
  foodId,
  icon,
  checked,
  onToggle,
  large = false,
}: {
  index: number;
  amount: string;
  unit: string;
  /** A size word at the name's front, drawn like a unit. */
  size: ReturnType<typeof sizeOfLine>;
  name: string;
  foodId: string | null;
  /** The icon address the page's read supplied; undefined reads the food's. */
  icon?: string | null;
  checked: boolean;
  onToggle: (index: number) => void;
  large?: boolean;
}) {
  const plain = plainText(name);
  const fade = useFadeTo(checked ? 0.5 : 1);
  const shown = nameAndNote(size ? size.rest : name);
  const text = large ? "text-xl leading-[26px]" : "text-base leading-[22px]";
  const ink = checked ? "text-muted line-through" : "text-foreground";
  const stacked = useWindowDimensions().fontScale >= ACCESSIBILITY_TEXT_SCALE;

  return (
    <Pressable
      accessibilityLabel={[amount, unit, plain].filter(Boolean).join(" ")}
      accessibilityRole="checkbox"
      accessibilityState={{ checked }}
      testID={`recipe-ingredient-${index}`}
      onPress={() => {
        lightImpact();
        onToggle(index);
      }}
    >
      <Animated.View
        className={`border-separator flex-row items-center border-t ${large ? "gap-3 py-3" : "gap-2.5 py-2"}`}
        style={fade}
      >
        <Tick selected={checked} />
        <IngredientIcon icon={icon} ingredientId={foodId} size={large ? 34 : undefined} />
        {/* At accessibility text sizes the amount takes a line of its own, under the name. */}
        <View className={`min-w-0 flex-1 ${stacked ? "gap-0.5" : "flex-row items-center"}`}>
          <View className={stacked ? "" : "min-w-0 flex-1"}>
            <Text className={`${text} ${ink}`}>
              {size ? (
                <Text className="text-accent-text font-bold">
                  {size.joined || !size.rest ? size.size : `${size.size} `}
                </Text>
              ) : null}
              <InlineMarkdown disableLinks={checked} text={shown.name} />
            </Text>
            {shown.note ? (
              <Text
                className={`text-muted ${large ? "text-base" : "text-sm"}`}
                testID="ingredient-note"
              >
                <InlineMarkdown disableLinks={checked} text={shown.note} />
              </Text>
            ) : null}
          </View>
          {amount || unit ? (
            <View
              className={`flex-row items-baseline gap-1 ${stacked ? "flex-wrap" : "shrink-0 pl-1"}`}
            >
              {amount ? (
                <AnimatedNumber className={`${text} font-bold ${ink}`} value={amount} />
              ) : null}
              {unit ? (
                <Text
                  className={`${text} font-bold ${checked ? "text-muted line-through" : "text-accent-text"}`}
                >
                  {unit}
                </Text>
              ) : null}
            </View>
          ) : null}
        </View>
      </Animated.View>
    </Pressable>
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
  const { mode } = useAmountDisplayPreference();
  const { formatUnitOnly } = useUnitFormatter(intl.locale);
  const sizeRules = useLoadedSpellingRules();
  const [checked, setChecked] = useState<ReadonlySet<number>>(() => new Set());
  const [accentForeground] = useThemeColor(["accent-foreground"] as const);
  const rows = ingredientRows(display, recipe.systemUsed).map((row) =>
    row.kind === "line" ? { ...row, icon: iconOf(row.line) } : row
  );
  const toggle = (index: number) => {
    const next = new Set(checked);

    if (!next.delete(index)) next.add(index);
    setChecked(next);
  };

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
        {rows.map((row) =>
          row.kind === "heading" ? (
            <Text
              key={row.key}
              className="text-muted border-separator border-t pt-[18px] pb-2 text-[15px] font-semibold"
            >
              {row.text}
            </Text>
          ) : (
            <Line
              key={row.key}
              amount={formatLineAmount(row.line.amount, row.line.amountMax, mode, row.line.unit)}
              checked={checked.has(row.index)}
              foodId={row.foodId}
              icon={row.icon}
              index={row.index}
              name={row.line.ingredientName}
              size={sizeOfLine(row.line.ingredientName, sizeRules)}
              unit={row.line.unit ? formatUnitOnly(row.line.unit, pluralAmount(row.line)) : ""}
              onToggle={toggle}
            />
          )
        )}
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
