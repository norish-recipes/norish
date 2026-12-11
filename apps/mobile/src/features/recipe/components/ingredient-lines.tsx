import React from "react";
import { Pressable, Text, View } from "react-native";
import Animated from "react-native-reanimated";
import { AnimatedNumber } from "@/components/animated-number";
import { IngredientIcon } from "@/components/ingredient-icon";
import { Tick } from "@/components/tick";
import { lightImpact } from "@/lib/haptics";
import { useFadeTo } from "@/lib/motion/fade-to";
import { plainText } from "@/lib/plain-text";
import { useIntl } from "react-intl";

import { useLoadedSpellingRules } from "@norish/shared-react/config";
import {
  useAmountDisplayPreference,
  usePageIngredients,
  useUnitFormatter,
} from "@norish/shared-react/recipes";
import { formatLineAmount, pluralAmount } from "@norish/shared/lib/format-amount";
import { sizeOfLine } from "@norish/shared/lib/spelling-keys";

import { ingredientRows } from "../utils/recipe-rows";
import { InlineMarkdown } from "./inline-markdown";

type PageLine = ReturnType<typeof usePageIngredients>[number];

// Two columns 20 pt apart, the gutter split between the cells' sides, so a lone last line keeps a
// column's width; a heading spans both.
const GUTTER = { marginHorizontal: -10 } as const;
const HALF = { width: "50%", paddingHorizontal: 10 } as const;
const WHOLE = { width: "100%", paddingHorizontal: 10 } as const;

const lineText = (large: boolean) => (large ? "text-xl leading-6.5" : "text-base leading-5.5");

/** One ingredient line that ticks: its amount, then unit and name as one run of text that wraps;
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
  const text = lineText(large);
  const ink = checked ? "text-muted line-through" : "text-foreground";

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
        <View className="min-w-0 flex-1 flex-row items-baseline gap-1">
          {amount ? <AnimatedNumber className={`${text} font-bold ${ink}`} value={amount} /> : null}
          <Text className={`min-w-0 flex-1 ${text} ${ink}`}>
            {unit ? <Text className="text-accent-text font-bold">{`${unit} `}</Text> : null}
            {size ? (
              <Text className="text-accent-text font-bold">
                {size.joined || !size.rest ? size.size : `${size.size} `}
              </Text>
            ) : null}
            <InlineMarkdown disableLinks={checked} text={size ? size.rest : name} />
          </Text>
        </View>
      </Animated.View>
    </Pressable>
  );
}

/** A recipe's lines under their headings. */
export function IngredientLines({
  rows,
  checked,
  onToggle,
  large = false,
  columns = false,
}: {
  rows: (ReturnType<typeof ingredientRows<PageLine>>[number] & { icon?: string | null })[];
  checked: ReadonlySet<number>;
  onToggle: (index: number) => void;
  large?: boolean;
  /** Two columns, for a wide pane. */
  columns?: boolean;
}) {
  const intl = useIntl();
  const { mode } = useAmountDisplayPreference();
  const { formatUnitOnly } = useUnitFormatter(intl.locale);
  const sizeRules = useLoadedSpellingRules();

  return (
    <View
      className={columns ? "flex-row flex-wrap" : undefined}
      style={columns ? GUTTER : undefined}
      testID="ingredient-rows"
    >
      {rows.map((row) => {
        const item =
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
              large={large}
              name={row.line.ingredientName}
              size={sizeOfLine(row.line.ingredientName, sizeRules)}
              unit={row.line.unit ? formatUnitOnly(row.line.unit, pluralAmount(row.line)) : ""}
              onToggle={onToggle}
            />
          );

        return columns ? (
          <View key={row.key} style={row.kind === "heading" ? WHOLE : HALF}>
            {item}
          </View>
        ) : (
          item
        );
      })}
    </View>
  );
}
