import type { ReactNode } from "react";
import React from "react";
import { Pressable, Text, View } from "react-native";
import { AmountName, amountNameLabel } from "@/components/amount-name";
import { Card } from "@/components/card";
import { Ionicons } from "@/components/icon";
import { SectionLabel } from "@/components/section-label";
import { useFreshRows } from "@/hooks/use-fresh-rows";
import { useTokenColor } from "@/hooks/use-token-color";
import { useText } from "@/lib/i18n/use-text";
import { useIntl } from "react-intl";

import type { GroceryToAdd } from "@norish/shared-react/groceries";
import { useUnitFormatter } from "@norish/shared-react/recipes";

import { useStoreColor } from "../hooks/use-store-color";
import { ToAddRowShell } from "./to-add-list";

/** A row's own Store, which opens the picker: "Store" where it goes to none, "Automatic" while the
 * server has not said. */
function StoreButton({ store, onPress }: Pick<GroceryToAdd, "store"> & { onPress: () => void }) {
  const text = useText();
  const muted = useTokenColor("muted");
  const color = useStoreColor(store?.color);
  const label = text("groceries.mobile.store");
  const automatic = store === undefined ? text("groceries.mobile.automatic") : null;

  return (
    <Pressable
      accessibilityLabel={`${label}: ${store?.name ?? automatic ?? text("groceries.mobile.noStore")}`}
      accessibilityRole="button"
      className="bg-default min-h-8 flex-row items-center gap-1.5 rounded-full px-3 py-1"
      hitSlop={{ top: 6, bottom: 6 }}
      testID="grocery-to-add-store"
      onPress={onPress}
    >
      {store ? <View className="size-2.5 rounded-full" style={{ backgroundColor: color }} /> : null}
      <Text
        className={`max-w-36 shrink text-sm ${store ? "text-foreground" : "text-muted"}`}
        numberOfLines={1}
      >
        {store?.name ?? automatic ?? label}
      </Text>
      <Ionicons color={muted} name="chevron-forward" size={12} />
    </Pressable>
  );
}

/** The groceries waiting for Add, each an amount, a name and its own Store, which is left out for
 * a household without Stores. `children` are rows after them. */
export function GroceriesToAdd({
  lines,
  hasStores,
  heading = true,
  markNew = false,
  onOpen,
  onRemove,
  onStore,
  children,
}: {
  lines: readonly GroceryToAdd[];
  hasStores: boolean;
  heading?: boolean;
  /** A row that joins the list is briefly on the accent. */
  markNew?: boolean;
  onOpen: (line: GroceryToAdd) => void;
  onRemove: (line: GroceryToAdd) => void;
  onStore: (line: GroceryToAdd) => void;
  children?: ReactNode;
}) {
  const intl = useIntl();
  const text = useText();
  const { formatAmountUnit } = useUnitFormatter(intl.locale);
  const { fresh } = useFreshRows(
    lines.map((line) => ({ key: line.key, value: line })),
    true
  );

  if (lines.length === 0 && !children) return null;

  return (
    <View className="gap-2">
      {heading ? (
        <SectionLabel className="uppercase">{text("groceries.pantry.toAdd")}</SectionLabel>
      ) : null}
      <Card>
        {lines.map((line, index) => {
          const amount = formatAmountUnit(line.amount, line.unit);

          return (
            <ToAddRowShell
              key={line.key}
              after={
                hasStores ? (
                  <StoreButton store={line.store} onPress={() => onStore(line)} />
                ) : undefined
              }
              first={index === 0}
              fresh={markNew ? fresh.has(line) : undefined}
              label={text("groceries.pantry.editEntry", {
                entry: amountNameLabel(amount, line.name),
              })}
              testID="grocery-to-add-row"
              onOpen={() => onOpen(line)}
              onRemove={() => onRemove(line)}
            >
              <AmountName amount={amount} className="flex-1 text-base" name={line.name} />
            </ToAddRowShell>
          );
        })}
        {children}
      </Card>
    </View>
  );
}
