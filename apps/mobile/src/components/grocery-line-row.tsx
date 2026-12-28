import type { ReactNode } from "react";
import React from "react";
import { Pressable, Text, View } from "react-native";
import { AmountName, amountNameLabel } from "@/components/amount-name";
import { IconButton } from "@/components/icon-button";
import { OnTheListChip } from "@/components/on-the-list-chip";
import { SliceHairline } from "@/components/slice-row";
import { Tick } from "@/components/tick";
import { EXPIRY_TONE_CLASS, usePantryStockText } from "@/hooks/use-pantry-stock-text";
import { Skeleton } from "heroui-native";
import { useIntl } from "react-intl";

import type { PantryIngredientDto } from "@norish/shared/contracts";

/** A line's row: its tick, its text, then what it ends with. */
export const GROCERY_LINE_ROW = "min-h-[58px] flex-row items-center gap-3 px-4 py-2";

/** A row's shell while its line loads: the tick and the name, in the row's own layout. */
export function GroceryLineRowSkeleton() {
  return (
    <View className={GROCERY_LINE_ROW}>
      <SliceHairline first={false} />
      <Skeleton className="size-6 rounded-full" />
      <Skeleton className="h-6 flex-1 rounded-md" />
    </View>
  );
}

type StockLine = { id: string; label: string } & ReturnType<
  ReturnType<typeof usePantryStockText>["line"]
>;

/** What the Pantry holds of a line, written where an entry says an amount or a date, and what a
 * screen reader says of the line. */
export function useLineStock(entries: readonly PantryIngredientDto[]) {
  const { entry: textOf, line, spoken } = usePantryStockText();
  const stock: StockLine[] = entries.some(
    (entry) => entry.amount !== null || entry.expiryDate !== null
  )
    ? entries.map((entry) => ({ id: entry.id, label: textOf(entry).name, ...line(entry) }))
    : [];

  return { stock, spoken: (label: string) => spoken(label, ...stock.map((own) => own.label)) };
}

/** A line's amount and name, `detail` under them, then what the Pantry holds of it. */
export function GroceryLineText({
  amount,
  name,
  detail,
  stock,
  testID,
}: {
  amount: string;
  name: string;
  detail?: ReactNode;
  stock: StockLine[];
  testID: string;
}) {
  return (
    <View className="min-w-0 flex-1">
      <AmountName amount={amount} className="text-base" name={name} />
      {detail}
      {stock.map(({ id, before, expiry }) => (
        <Text key={id} className="text-muted text-sm" testID={`${testID}-stock`}>
          {before}
          <Text className={EXPIRY_TONE_CLASS[expiry.tone]}>{expiry.text}</Text>
        </Text>
      ))}
    </View>
  );
}

/** What a line ends with: keeping it in the Pantry, or that its food is already on the list. */
export function GroceryLineEnd({
  canKeep,
  onTheList,
  testID,
  onKeep,
}: {
  canKeep: boolean;
  onTheList: boolean;
  testID: string;
  onKeep: () => void;
}) {
  const intl = useIntl();

  if (canKeep) {
    return (
      <IconButton
        icon="file-tray-full-outline"
        label={intl.formatMessage({ id: "groceries.pantry.add" })}
        testID={`${testID}-keep`}
        onPress={onKeep}
      />
    );
  }

  return onTheList ? <OnTheListChip testID={`${testID}-on-the-list`} /> : null;
}

/**
 * One ingredient line: a round tick, the amount and the name. A line to buy can be kept ("we keep
 * this"); a kept line says what the Pantry holds of it, and when its food is already on the list.
 */
export function GroceryLineRow({
  amount,
  name,
  selected,
  canKeep,
  onTheList,
  entries = [],
  testID,
  onToggle,
  onKeep,
}: {
  amount: string;
  name: string;
  selected: boolean;
  canKeep: boolean;
  onTheList: boolean;
  /** The entries at home that cover the line; written where one says an amount or a date. */
  entries?: readonly PantryIngredientDto[];
  testID: string;
  onToggle: () => void;
  onKeep: () => void;
}) {
  const { stock, spoken } = useLineStock(entries);

  return (
    <View className={GROCERY_LINE_ROW}>
      {/* Each line sits under its section's heading, so every one has the hairline above it. */}
      <SliceHairline first={false} />
      <Pressable
        accessibilityLabel={spoken(amountNameLabel(amount, name))}
        accessibilityRole="checkbox"
        accessibilityState={{ checked: selected }}
        className="min-h-6 flex-1 flex-row items-center gap-3"
        testID={testID}
        onPress={onToggle}
      >
        <Tick selected={selected} />
        <GroceryLineText amount={amount} name={name} stock={stock} testID={testID} />
      </Pressable>
      <GroceryLineEnd canKeep={canKeep} testID={testID} onKeep={onKeep} onTheList={onTheList} />
    </View>
  );
}
