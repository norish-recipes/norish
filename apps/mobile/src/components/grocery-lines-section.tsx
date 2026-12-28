import type { ReactNode } from "react";
import React from "react";
import { Text, View } from "react-native";
import { Card } from "@/components/card";
import { PillButton } from "@/components/pill-button";
import { Skeleton } from "heroui-native";
import { useIntl } from "react-intl";

/** A section's heading bar inside its card, as web draws a Store's: name, count, then select-all. */
const HEADER = "min-h-[54px] flex-row items-center gap-2.5 py-2.5 pr-3 pl-4";

/** A section's shell while its lines load: the heading's name and pill over the rows given. */
export function GroceryLinesSectionSkeleton({ children }: { children: ReactNode }) {
  return (
    <Card>
      <View className={HEADER}>
        <Skeleton className="h-5 w-24 rounded-md" />
        <View className="flex-1" />
        <Skeleton className="h-[34px] w-24 rounded-full" />
      </View>
      {children}
    </Card>
  );
}

/** One section of a sheet that adds groceries: a card whose heading has its name, how many of its
 * rows are ticked and select-all, then its rows. `inset` draws it inside another section. */
export function GroceryLinesSection({
  title,
  count,
  toggleAll,
  inset = false,
  testID,
  children,
}: {
  title: string;
  count: { selected: number; total: number };
  /** Ticks every row, or unticks them once all are. */
  toggleAll?: { isAll: boolean; onPress: () => void };
  inset?: boolean;
  testID: string;
  children: ReactNode;
}) {
  const intl = useIntl();

  return (
    <Card surface={inset} testID={testID}>
      <View className={HEADER}>
        {/* The count grows from nothing, so it gives way first; a long title then truncates. */}
        <Text className="text-foreground shrink text-base font-semibold" numberOfLines={1}>
          {title}
        </Text>
        <Text
          className="text-muted min-w-0 flex-1 text-sm"
          numberOfLines={1}
          style={{ fontVariant: ["tabular-nums"] }}
        >
          {intl.formatMessage({ id: "groceries.panel.selectedCount" }, count)}
        </Text>
        {toggleAll ? (
          <PillButton
            label={intl.formatMessage({
              id: toggleAll.isAll ? "common.actions.deselectAll" : "common.actions.selectAll",
            })}
            testID={`${testID}-toggle`}
            onPress={toggleAll.onPress}
          />
        ) : null}
      </View>
      {children}
    </Card>
  );
}
