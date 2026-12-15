import React from "react";
import { Text, View } from "react-native";
import { Card } from "@/components/card";
import { Ionicons } from "@/components/icon";
import { IngredientIcon } from "@/components/ingredient-icon";
import { NativeMenu } from "@/components/native-menu";
import { SectionLabel } from "@/components/section-label";
import { SliceHairline } from "@/components/slice-row";
import { useAccentTextColor } from "@/hooks/use-accent-text-color";
import { useLargeText } from "@/hooks/use-large-text";
import { usePantryStockText } from "@/hooks/use-pantry-stock-text";
import { useTokenColor } from "@/hooks/use-token-color";
import { useIntl } from "react-intl";

import type { ToAddRow } from "@norish/shared-react/groceries";

type FoodRow = Extract<ToAddRow, { status: "food" }>;

function DateChip({ date, text }: { date: string | null; text: string }) {
  const muted = useTokenColor("muted");
  const accentText = useAccentTextColor();

  return (
    <View className="bg-default min-h-8 flex-row items-center gap-1.5 self-center rounded-full px-3 py-1">
      {date ? null : <Ionicons color={muted} name="calendar-outline" size={14} />}
      <Text
        className={date ? "text-sm font-medium" : "text-muted text-sm"}
        style={date ? { color: accentText } : undefined}
      >
        {text}
      </Text>
    </View>
  );
}

function Row({
  row,
  first,
  onOpen,
  onRemove,
}: {
  row: FoodRow;
  first: boolean;
  onOpen: () => void;
  onRemove: () => void;
}) {
  const intl = useIntl();
  const stacked = useLargeText();
  const { name, amount, chip: chipText, label } = usePantryStockText().toAdd(row);
  const { food } = row;
  const chip = <DateChip date={row.expiryDate} text={chipText} />;
  const removeLabel = intl.formatMessage({ id: "common.actions.remove" });

  return (
    // VoiceOver hears the row as one button: a tap corrects it, its Remove action takes it off.
    <View
      accessible
      accessibilityActions={[{ name: "remove", label: removeLabel }]}
      accessibilityLabel={label}
      accessibilityRole="button"
      testID="pantry-to-add-row"
      onAccessibilityAction={({ nativeEvent }) => {
        if (nativeEvent.actionName === "remove") onRemove();
      }}
      onAccessibilityTap={onOpen}
    >
      <NativeMenu
        items={[
          {
            key: "remove",
            label: removeLabel,
            systemImage: "trash",
            destructive: true,
            onPress: onRemove,
          },
        ]}
        label={label}
        testID="pantry-to-add-row-menu"
        onPress={onOpen}
      >
        {/* Opaque, as the long press lifts a snapshot of the row. */}
        <View className="bg-sand">
          <SliceHairline first={first} />
          <View className="min-h-14 flex-row items-center gap-3 px-3.5 py-2">
            <IngredientIcon ingredientId={typeof food === "string" ? null : food.ingredientId} />
            <View className="min-w-0 flex-1 items-start">
              <Text className="text-foreground text-base">{name}</Text>
              {amount ? <Text className="text-muted text-sm">{amount}</Text> : null}
              {stacked ? <View className="pt-1">{chip}</View> : null}
            </View>
            {stacked ? null : chip}
          </View>
        </View>
      </NativeMenu>
    </View>
  );
}

/** The foods waiting for Add, each with its amount and a date chip: a tap corrects a row, a long
 * press offers to remove it. */
export function ToAddList({
  rows,
  onOpen,
  onRemove,
}: {
  rows: readonly FoodRow[];
  onOpen: (row: FoodRow) => void;
  onRemove: (row: FoodRow) => void;
}) {
  const intl = useIntl();

  if (rows.length === 0) return null;

  return (
    <View className="gap-2">
      <SectionLabel className="uppercase">
        {intl.formatMessage({ id: "groceries.pantry.toAdd" })}
      </SectionLabel>
      <Card>
        {rows.map((row, index) => (
          <Row
            key={row.key}
            first={index === 0}
            row={row}
            onOpen={() => onOpen(row)}
            onRemove={() => onRemove(row)}
          />
        ))}
      </Card>
    </View>
  );
}
