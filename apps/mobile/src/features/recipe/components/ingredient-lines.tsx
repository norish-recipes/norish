import React from "react";
import { Pressable, Text, useWindowDimensions, View } from "react-native";
import Animated from "react-native-reanimated";
import { AnimatedNumber } from "@/components/animated-number";
import { IngredientIcon } from "@/components/ingredient-icon";
import { Tick } from "@/components/tick";
import { lightImpact } from "@/lib/haptics";
import { useFadeTo } from "@/lib/motion/fade-to";
import { plainText } from "@/lib/plain-text";
import { ACCESSIBILITY_TEXT_SCALE } from "@/lib/text-scale";
import { useIntl } from "react-intl";

import { useLoadedSpellingRules } from "@norish/shared-react/config";
import {
  nameAndNote,
  useAmountDisplayPreference,
  usePageIngredients,
  useUnitFormatter,
} from "@norish/shared-react/recipes";
import { formatLineAmount, pluralAmount } from "@norish/shared/lib/format-amount";
import { sizeOfLine } from "@norish/shared/lib/spelling-keys";

import { ingredientRows } from "../utils/recipe-rows";
import { InlineMarkdown } from "./inline-markdown";
import { Ruler } from "./ruler";
import { useWidths } from "./use-widths";

type PageLine = ReturnType<typeof usePageIngredients>[number];

const lineText = (large: boolean) => (large ? "text-xl leading-6.5" : "text-base leading-5.5");

/** The columns' widths and the longest unit word's: undefined while unmeasured, zero with none. */
type Columns = { amount?: number; unit?: number; unitWord?: number };

/** One ingredient line that ticks: amount, unit, then the name with its note muted beneath it;
 * `large` is cook mode's, read from across the counter. */
function Line({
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
  stacked,
  columns,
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
  /** Amount and unit above the name instead of in columns. */
  stacked: boolean;
  columns: Columns;
}) {
  const plain = plainText(name);
  const fade = useFadeTo(checked ? 0.5 : 1);
  const shown = nameAndNote(size ? size.rest : name);
  const text = lineText(large);
  const ink = checked ? "text-muted line-through" : "text-foreground";
  const amountText = amount ? (
    <AnimatedNumber className={`${text} font-bold ${ink}`} value={amount} />
  ) : null;
  const unitClass = `${text} font-bold ${checked ? "text-muted line-through" : "text-accent-text"}`;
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
                {/* A word to a Text, shrunk to fit at the largest sizes rather than broken. */}
                {unit
                  ? unit.split(" ").map((word) => (
                      <Text
                        key={word}
                        adjustsFontSizeToFit
                        className={`max-w-full shrink ${unitClass}`}
                        numberOfLines={1}
                      >
                        {word}
                      </Text>
                    ))
                  : null}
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
                // The longest word outweighs the cap: a unit wraps between words only.
                style={{ width: columns.unit, minWidth: columns.unitWord }}
                testID="ingredient-unit-column"
              >
                {unit ? <Text className={unitClass}>{unit}</Text> : null}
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
  const [widths, record] = useWidths();
  const stacked = useWindowDimensions().fontScale >= ACCESSIBILITY_TEXT_SCALE;
  const shown = rows.map((row) =>
    row.kind === "heading"
      ? row
      : {
          ...row,
          amount: formatLineAmount(row.line.amount, row.line.amountMax, mode, row.line.unit),
          unit: row.line.unit ? formatUnitOnly(row.line.unit, pluralAmount(row.line)) : "",
        }
  );
  const values = (column: "amount" | "unit") => [
    ...new Set(shown.flatMap((row) => (row.kind === "line" && row[column] ? [row[column]] : []))),
  ];
  const columns = [
    { column: "amount", values: values("amount") },
    { column: "unit", values: values("unit") },
    {
      column: "unitWord",
      values: [...new Set(values("unit").flatMap((unit) => unit.split(" ")))],
    },
  ] as const;
  // A hidden tab reports no width; the last one stands. A point spare keeps rounding off a wrap.
  const measure = (column: keyof Columns, width: number) => {
    if (width) record(column, Math.ceil(width) + 1);
  };
  const widthOf = (column: keyof Columns) =>
    columns.some((it) => it.column === column && it.values.length) ? widths[column] : 0;
  // Rows keep their place unseen until every column in use has a width.
  const ready = stacked || columns.every(({ column }) => widthOf(column) !== undefined);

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
      <View className={ready ? "" : "opacity-0"} testID="ingredient-rows">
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
              columns={{
                amount: widthOf("amount"),
                unit: widthOf("unit"),
                unitWord: widthOf("unitWord"),
              }}
              foodId={row.foodId}
              icon={row.icon}
              index={row.index}
              large={large}
              stacked={stacked}
              name={row.line.ingredientName}
              size={sizeOfLine(row.line.ingredientName, sizeRules)}
              unit={row.unit}
              onToggle={onToggle}
            />
          )
        )}
      </View>
    </>
  );
}
