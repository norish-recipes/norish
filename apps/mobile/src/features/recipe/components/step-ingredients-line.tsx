import type { ReactNode } from "react";
import type { SharedValue } from "react-native-reanimated";
import React, { useState } from "react";
import { Pressable, Text, View } from "react-native";
import Animated, { useAnimatedStyle, useSharedValue } from "react-native-reanimated";
import { Ionicons } from "@/components/icon";
import {
  IngredientIcon,
  IngredientIconSlots,
  IngredientIconStack,
} from "@/components/ingredient-icon";
import { timedTo } from "@/lib/motion/timed";
import { plainText } from "@/lib/plain-text";
import { useThemeColor } from "heroui-native";
import { useIntl } from "react-intl";

import type { StepIngredientRefLike } from "@norish/shared/lib/step-ingredients";
import {
  collapsedStepIngredients,
  fittedNameCount,
  stepIngredientItems,
  stepLineWidth,
  useAmountDisplayPreference,
  usePageIconOf,
  usePageIngredients,
  useUnitFormatter,
} from "@norish/shared-react/recipes";
import { formatAmount } from "@norish/shared/lib/format-amount";

import { rowHairline } from "../utils/row-hairline";
import { Ruler } from "./ruler";
import { useWidths } from "./use-widths";

type Line = ReturnType<typeof usePageIngredients>[number];

/** The line's `gap-2`, the chevron's size and the icon stack's overlap, in points. */
const GAP = 8;
const CHEVRON = 16;
const ICON_OVERLAP = 6;

type Item = ReturnType<typeof stepIngredientItems<Line>>[number] & {
  foodId: string | null;
  icon: string | null | undefined;
};

/** The line's named foods and how many of them fit, from its parts laid out unseen. */
function useFittedNames(items: Item[], text: string, iconSize: number) {
  const named = collapsedStepIngredients(items).shown;
  const names = named.map((item) => plainText(item.name));
  const written = names.map((_, index) => names.slice(0, index + 1).join(", "));
  // The line's own width, "+N", each run of names by its text and each food's icon.
  const [widths, record] = useWidths();
  const nameKey = (index: number) => `names:${written[index]}`;
  const iconKey = (index: number) => `icon:${named[index]!.ingredientOrder}`;
  const widthOf = (count: number) =>
    stepLineWidth({
      icons: names.slice(0, count).map((_, index) => (widths[iconKey(index)] ? iconSize : 0)),
      overlap: ICON_OVERLAP,
      gap: GAP,
      // A point spare keeps a rounded width from truncating the last name.
      names: (widths[nameKey(count - 1)] ?? 0) + 1,
      more: count < items.length ? (widths.more ?? 0) : null,
    });
  const { line: width = 0, more = 0 } = widths;
  const measured =
    width > 0 &&
    more > 0 &&
    named.every(
      (_, index) => widths[nameKey(index)] !== undefined && widths[iconKey(index)] !== undefined
    );

  return {
    names,
    measured,
    count: measured ? fittedNameCount(names.length, width - GAP - CHEVRON, widthOf) : names.length,
    // A hidden tab reports no width, here and below; the last one stands.
    onWidth: (next: number) => next && record("line", next),
    ruler: (
      <Ruler>
        {written.map((run, index) => (
          <Text
            key={run}
            className={text}
            testID="step-ingredients-ruler-names"
            onLayout={({ nativeEvent: { layout } }) =>
              layout.width && record(nameKey(index), layout.width)
            }
          >
            {run}
          </Text>
        ))}
        <Text
          className={`font-semibold ${text}`}
          testID="step-ingredients-ruler-more"
          onLayout={({ nativeEvent: { layout } }) => layout.width && record("more", layout.width)}
        >
          {`+${items.length}`}
        </Text>
        <IngredientIconSlots rows={[]}>
          {named.map((item, index) => (
            <View
              key={item.ingredientOrder}
              onLayout={({ nativeEvent: { layout } }) => record(iconKey(index), layout.width)}
            >
              {item.named ? (
                <IngredientIcon icon={item.icon} ingredientId={item.foodId} size={iconSize} />
              ) : null}
            </View>
          ))}
        </IngredientIconSlots>
      </Ruler>
    ),
  };
}

/** `children` folding open beneath the line and shut again, their height and opacity together;
 * Reduce Motion snaps `progress`. Hidden from VoiceOver while shut. */
function Fold({
  open,
  progress,
  children,
}: {
  open: boolean;
  progress: SharedValue<number>;
  children: ReactNode;
}) {
  const height = useSharedValue(0);
  const style = useAnimatedStyle(() => ({
    height: progress.get() * height.get(),
    opacity: progress.get(),
  }));

  return (
    <Animated.View
      accessibilityElementsHidden={!open}
      importantForAccessibility={open ? "auto" : "no-hide-descendants"}
      style={[{ overflow: "hidden" }, style]}
    >
      <View
        className="absolute inset-x-0 top-0"
        onLayout={({ nativeEvent: { layout } }) => height.set(layout.height)}
      >
        {children}
      </View>
    </Animated.View>
  );
}

/** A step's Step Ingredients as one muted line: icons, as many whole names as fit and "+N".
 * The line stays as it is and folds open every line with its amount; `large` is cook mode's. */
export function StepIngredientsLine({
  refs,
  lines,
  systemUsed,
  large = false,
}: {
  refs: StepIngredientRefLike[];
  lines: Line[];
  systemUsed: string;
  large?: boolean;
}) {
  const intl = useIntl();
  const { mode } = useAmountDisplayPreference();
  const { formatUnitOnly } = useUnitFormatter(intl.locale);
  const iconOf = usePageIconOf();
  const [muted] = useThemeColor(["muted"] as const);
  const [open, setOpen] = useState(false);
  const fold = useSharedValue(0);
  const turn = useAnimatedStyle(() => ({ transform: [{ rotate: `${fold.get() * 180}deg` }] }));
  const items = stepIngredientItems(refs, lines, systemUsed).map((item) => ({
    ...item,
    foodId: item.named ? (item.line.ingredientId ?? null) : null,
    icon: item.named ? iconOf({ systemUsed, order: item.ingredientOrder }) : null,
  }));

  const text = large ? "text-base" : "text-sm";
  const iconSize = large ? 26 : 20;
  const { names, count, measured, onWidth, ruler } = useFittedNames(items, text, iconSize);

  if (items.length === 0) return null;

  const { shown, more } = collapsedStepIngredients(items, count);
  const label = intl.formatMessage(
    { id: "recipes.detail.stepIngredients" },
    { count: items.length }
  );

  return (
    <IngredientIconSlots rows={items}>
      <View
        testID="step-ingredients"
        onLayout={({ nativeEvent: { layout } }) => onWidth(layout.width)}
      >
        {ruler}
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ expanded: open }}
          // Held back, in its place, until the names are fitted.
          className={`min-h-8 flex-row items-center gap-2 self-stretch ${open || measured ? "" : "opacity-0"}`}
          hitSlop={4}
          testID="step-ingredients-toggle"
          onPress={() => {
            setOpen(!open);
            fold.set(timedTo(open ? 0 : 1, 200));
          }}
        >
          <View className="min-w-0 flex-1 flex-row items-center gap-2">
            <IngredientIconStack items={shown.filter((item) => item.named)} size={iconSize} />
            <Text
              className={`text-muted min-w-0 shrink ${text}`}
              numberOfLines={1}
              testID="step-ingredients-names"
            >
              {shown.length > 0 ? names.slice(0, shown.length).join(", ") : label}
            </Text>
            {more > 0 ? (
              <Text className={`text-foreground font-semibold ${text}`}>{`+${more}`}</Text>
            ) : null}
          </View>
          <Animated.View style={turn}>
            <Ionicons color={muted} name="chevron-down" size={CHEVRON} />
          </Animated.View>
        </Pressable>
        <Fold open={open} progress={fold}>
          <View className="border-separator border-t">
            {items.map((item, index) => {
              const amount = item.amount != null ? formatAmount(item.amount, mode, item.unit) : "";
              const unit = item.unit ? formatUnitOnly(item.unit, item.amount) : "";

              return (
                <View
                  key={item.ingredientOrder}
                  className={`flex-row items-center gap-2.5 py-2 ${rowHairline(items, index)}`}
                >
                  {item.named ? (
                    <IngredientIcon
                      icon={item.icon}
                      ingredientId={item.foodId}
                      size={large ? 28 : 24}
                    />
                  ) : null}
                  <Text
                    className={`text-foreground min-w-0 shrink ${large ? "text-lg" : "text-base"}`}
                  >
                    {amount ? (
                      <Text className="text-accent-text font-bold">{`${amount} `}</Text>
                    ) : null}
                    {unit ? <Text className="text-accent-text font-bold">{`${unit} `}</Text> : null}
                    {plainText(item.name)}
                  </Text>
                </View>
              );
            })}
          </View>
        </Fold>
      </View>
    </IngredientIconSlots>
  );
}
