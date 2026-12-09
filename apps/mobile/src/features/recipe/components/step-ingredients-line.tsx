import React, { useState } from "react";
import { Pressable, Text, View } from "react-native";
import { Ionicons } from "@/components/icon";
import { IngredientIcon, IngredientIconSlots } from "@/components/ingredient-icon";
import { plainText } from "@/lib/plain-text";
import { useThemeColor } from "heroui-native";
import { useIntl } from "react-intl";

import type { StepIngredientRefLike } from "@norish/shared/lib/step-ingredients";
import { useHiddenItemVisibility } from "@norish/shared-react/reader";
import {
  collapsedStepIngredients,
  nameAndNote,
  useAmountDisplayPreference,
  usePageIconOf,
  usePageIngredients,
  useUnitFormatter,
} from "@norish/shared-react/recipes";
import { formatAmount } from "@norish/shared/lib/format-amount";
import { namesNoFood } from "@norish/shared/lib/ingredient-text";
import { resolveStepIngredients } from "@norish/shared/lib/step-ingredients";

type Line = ReturnType<typeof usePageIngredients>[number];

/**
 * A step's Step Ingredients as one muted line under it: their icons stacked and up to three
 * names, "+N" for the rest. It opens in place to every line with its amount; `large` is cook mode's.
 */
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
  const { showIngredientIcons } = useHiddenItemVisibility();
  const [muted] = useThemeColor(["muted"] as const);
  const [open, setOpen] = useState(false);
  const resolved = resolveStepIngredients(
    refs,
    lines.map((line) => ({
      ingredientName: line.ingredientName,
      amount: line.amount == null ? null : Number(line.amount),
      unit: line.unit ?? null,
      systemUsed: line.systemUsed,
      order: line.order,
    })),
    systemUsed
  );

  if (resolved.length === 0) return null;

  const lineAt = new Map(
    lines.filter((line) => line.systemUsed === systemUsed).map((line) => [line.order, line])
  );
  const items = resolved.map((item) => {
    const named = !namesNoFood(item.name);

    return {
      ...item,
      foodId: named ? (lineAt.get(item.ingredientOrder)?.ingredientId ?? null) : null,
      icon: named ? iconOf({ systemUsed, order: item.ingredientOrder }) : null,
      named,
    };
  });
  const { shown, more } = collapsedStepIngredients(items);
  const count = intl.formatMessage(
    { id: "recipes.detail.stepIngredients" },
    { count: resolved.length }
  );
  const text = large ? "text-base" : "text-sm";
  const iconSize = large ? 26 : 20;

  return (
    <IngredientIconSlots rows={items}>
      <View testID="step-ingredients">
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ expanded: open }}
          className="min-h-8 flex-row items-center gap-2 self-start"
          hitSlop={4}
          testID="step-ingredients-toggle"
          onPress={() => setOpen(!open)}
        >
          {open ? (
            <Text className={`text-foreground font-semibold ${text}`}>{count}</Text>
          ) : (
            <>
              <View className="flex-row">
                {shown
                  .filter((item) => item.named && showIngredientIcons)
                  .map((item, index) => (
                    <View
                      key={item.ingredientOrder}
                      className={`bg-surface border-surface rounded-full border-2 ${index > 0 ? "-ml-1.5" : ""}`}
                    >
                      <IngredientIcon icon={item.icon} ingredientId={item.foodId} size={iconSize} />
                    </View>
                  ))}
              </View>
              <Text className={`text-muted min-w-0 shrink ${text}`} numberOfLines={1}>
                {shown.length > 0
                  ? shown.map((item) => plainText(nameAndNote(item.name).name)).join(", ")
                  : count}
              </Text>
              {more > 0 ? (
                <Text className={`text-foreground font-semibold ${text}`}>{`+${more}`}</Text>
              ) : null}
            </>
          )}
          <Ionicons color={muted} name={open ? "chevron-up" : "chevron-down"} size={16} />
        </Pressable>
        {open ? (
          <View className="mt-1">
            {items.map((item) => {
              const amount = item.amount != null ? formatAmount(item.amount, mode, item.unit) : "";
              const unit = item.unit ? formatUnitOnly(item.unit, item.amount) : "";

              return (
                <View key={item.ingredientOrder} className="flex-row items-center gap-2.5 py-1">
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
                    {amount ? <Text className="font-bold">{`${amount} `}</Text> : null}
                    {unit ? <Text className="text-accent-text font-bold">{`${unit} `}</Text> : null}
                    {plainText(item.name)}
                  </Text>
                </View>
              );
            })}
          </View>
        ) : null}
      </View>
    </IngredientIconSlots>
  );
}
