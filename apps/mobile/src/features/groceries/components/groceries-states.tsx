import type { ReactNode } from "react";
import React from "react";
import { View } from "react-native";
import { EmptyCard } from "@/components/empty-card";
import { FoldColumns } from "@/components/fold-columns";
import { useWindowLayout } from "@/lib/window-layout";
import { Skeleton } from "heroui-native";
import { useIntl } from "react-intl";

import { CARD_ROWS } from "../utils/card-columns";

/** Nothing on the list yet: groceries come from a recipe or from Add items. */
export function GroceriesEmpty() {
  const intl = useIntl();

  return (
    <EmptyCard
      icon="cart-outline"
      placement="screen"
      testID="groceries-empty"
      title={intl.formatMessage({ id: "groceries.empty.title" })}
    />
  );
}

/** A card of skeleton rows in the real card's shell; a heading sits above the first row. */
export function SkeletonCard({
  rows,
  rowClassName,
  rowHeight,
  heading,
  className = "bg-surface",
  children,
}: {
  rows: number;
  rowClassName: string;
  rowHeight?: number;
  heading?: ReactNode;
  /** The card's fill; a sheet's is `bg-sand`. */
  className?: string;
  children: ReactNode;
}) {
  return (
    <View className={`${className} overflow-hidden rounded-3xl`}>
      {heading}
      {Array.from({ length: rows }, (_, index) => (
        <View
          key={index}
          className={`flex-row items-center ${rowClassName} ${heading || index > 0 ? "border-separator border-t" : ""}`}
          style={rowHeight === undefined ? undefined : { height: rowHeight }}
        >
          {children}
        </View>
      ))}
    </View>
  );
}

/** What the list looks like while it loads: two sections of rows, in the real shells. */
export function GroceriesSkeleton() {
  const { unfolded } = useWindowLayout();
  const [first, second] = [4, 3].map((rows) => (
    <SkeletonCard
      key={rows}
      heading={
        <View
          className="bg-default flex-row items-center gap-2.5 px-4"
          style={{ height: CARD_ROWS.heading }}
        >
          <Skeleton className="size-2.5 rounded-full" />
          <Skeleton className="h-5 w-28 rounded-md" />
        </View>
      }
      rowClassName="gap-3.5 px-4"
      rowHeight={CARD_ROWS.line}
      rows={rows}
    >
      <Skeleton className="size-6 rounded-full" />
      <Skeleton className="h-5 flex-1 rounded-md" />
      <Skeleton className="h-5 w-12 rounded-md" />
    </SkeletonCard>
  ));

  return (
    <View className={unfolded ? "" : "gap-3.5 px-5"} testID="groceries-skeleton">
      {unfolded ? <FoldColumns at={0} left={first} right={second} /> : [first, second]}
    </View>
  );
}
