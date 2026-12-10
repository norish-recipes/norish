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
import { Ruler } from "./ruler";
import { SectionCard } from "./section-card";

type PageLine = ReturnType<typeof usePageIngredients>[number];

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

const lineText = (large: boolean) => (large ? "text-xl leading-6.5" : "text-base leading-5.5");

/** The amount and unit columns' widths: unmeasured while undefined, zero where no line has one. */
type Columns = { amount?: number; unit?: number };

/** One ingredient line that ticks: amount, unit, then the name with its note muted beneath it;
 * `large` is cook mode's, read from across the counter. */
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
  columns = {},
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
  columns?: Columns;
}) {
  const plain = plainText(name);
  const fade = useFadeTo(checked ? 0.5 : 1);
  const shown = nameAndNote(size ? size.rest : name);
  const text = lineText(large);
  const ink = checked ? "text-muted line-through" : "text-foreground";
  const stacked = useWindowDimensions().fontScale >= ACCESSIBILITY_TEXT_SCALE;
  const amountText = amount ? (
    <AnimatedNumber className={`${text} font-bold ${ink}`} value={amount} />
  ) : null;
  const unitText = unit ? (
    <Text
      className={`${text} font-bold ${checked ? "text-muted line-through" : "text-accent-text"}`}
    >
      {unit}
    </Text>
  ) : null;
  const nameText = (
    <>
      <Text className={`${text} ${ink}`}>
        {size ? (
          <Text className="text-accent-text font-bold">
            {size.joined || !size.rest ? size.size : `${size.size} `}
          </Text>
        ) : null}
        <InlineMarkdown disableLinks={checked} text={shown.name} />
      </Text>
      {shown.note ? (
        <Text className={`text-muted ${large ? "text-base" : "text-sm"}`} testID="ingredient-note">
          <InlineMarkdown disableLinks={checked} text={shown.note} />
        </Text>
      ) : null}
    </>
  );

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
        className={`border-separator flex-row items-center gap-2 border-t ${large ? "py-3" : "py-2"}`}
        style={fade}
      >
        <Tick selected={checked} />
        <IngredientIcon icon={icon} ingredientId={foodId} size={large ? 34 : undefined} />
        {/* At accessibility text sizes the columns would leave the name no room, so amount and unit
            take a line of their own above it. */}
        {stacked ? (
          <View className="min-w-0 flex-1 gap-0.5">
            {amount || unit ? (
              <View className="flex-row flex-wrap items-baseline gap-1">
                {amountText}
                {unitText}
              </View>
            ) : null}
            {nameText}
          </View>
        ) : (
          <>
            {amount || columns.amount ? (
              <View
                className="items-end"
                style={{ width: columns.amount }}
                testID="ingredient-amount-column"
              >
                {amountText}
              </View>
            ) : null}
            {unit || columns.unit ? (
              <View
                className="max-w-[35%]"
                style={{ width: columns.unit }}
                testID="ingredient-unit-column"
              >
                {unitText}
              </View>
            ) : null}
            <View className="min-w-0 flex-1">{nameText}</View>
          </>
        )}
      </Animated.View>
    </Pressable>
  );
}

/** A recipe's lines under their headings, every amount and unit in a column as wide as the
 * widest one. */
export function IngredientLines({
  rows,
  checked,
  onToggle,
  large = false,
}: {
  rows: (ReturnType<typeof ingredientRows<PageLine>>[number] & { icon?: string | null })[];
  checked: ReadonlySet<number>;
  onToggle: (index: number) => void;
  large?: boolean;
}) {
  const intl = useIntl();
  const { mode } = useAmountDisplayPreference();
  const { formatUnitOnly } = useUnitFormatter(intl.locale);
  const sizeRules = useLoadedSpellingRules();
  const [widths, setWidths] = useState<Columns>({});
  const shown = rows.map((row) =>
    row.kind === "heading"
      ? row
      : {
          ...row,
          amount: formatLineAmount(row.line.amount, row.line.amountMax, mode, row.line.unit),
          unit: row.line.unit ? formatUnitOnly(row.line.unit, pluralAmount(row.line)) : "",
        }
  );
  const values = (column: keyof Columns) => [
    ...new Set(shown.flatMap((row) => (row.kind === "line" && row[column] ? [row[column]] : []))),
  ];
  const columns = [
    { column: "amount", values: values("amount") },
    { column: "unit", values: values("unit") },
  ] as const;
  // A hidden tab reports no width; the last one stands. A point spare keeps rounding off a wrap.
  const measure = (column: keyof Columns, width: number) => {
    const next = Math.ceil(width) + 1;

    if (width) setWidths((all) => (all[column] === next ? all : { ...all, [column]: next }));
  };
  const widthOf = (column: keyof Columns) => (values(column).length ? widths[column] : 0);

  return (
    <>
      <Ruler>
        {columns.map(({ column, values }) => (
          <View
            key={column}
            testID={`ingredient-${column}-ruler`}
            onLayout={({ nativeEvent: { layout } }) => measure(column, layout.width)}
          >
            {values.map((value) => (
              <Text key={value} className={`${lineText(large)} font-bold tabular-nums`}>
                {value}
              </Text>
            ))}
          </View>
        ))}
      </Ruler>
      {shown.map((row) =>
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
            amount={row.amount}
            checked={checked.has(row.index)}
            columns={{ amount: widthOf("amount"), unit: widthOf("unit") }}
            foodId={row.foodId}
            icon={row.icon}
            index={row.index}
            large={large}
            name={row.line.ingredientName}
            size={sizeOfLine(row.line.ingredientName, sizeRules)}
            unit={row.unit}
            onToggle={onToggle}
          />
        )
      )}
    </>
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
