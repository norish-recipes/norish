import React from "react";
import { View } from "react-native";
import { useWindowLayout } from "@/lib/window-layout";
import { Skeleton } from "heroui-native";

import type { RecipeViewMode } from "@norish/shared/contracts/zod/device-preferences";

const ROWS = [0, 1, 2, 3, 4, 5, 6, 7];

/** The Library's loading state: placeholders the size of its cards, in the layout it will draw. */
export function LibrarySkeleton({ variant }: { variant: RecipeViewMode }) {
  const { unfolded } = useWindowLayout();
  const wraps = variant === "grid" || unfolded;
  const cell =
    variant === "grid" ? (unfolded ? "w-[23.9%]" : "w-[48%]") : unfolded ? "w-[49.3%]" : null;

  return (
    <View
      className={wraps ? "flex-row flex-wrap justify-between gap-y-3 px-5" : "gap-3 px-5"}
      testID="library-skeleton"
    >
      {(unfolded ? ROWS : ROWS.slice(0, 6)).map((row) => {
        const card = (
          <Skeleton
            key={row}
            className={
              variant === "grid"
                ? "h-[286px] w-full rounded-3xl"
                : "h-[116px] w-full rounded-[20px]"
            }
          />
        );

        return cell ? (
          <View key={row} className={`${cell} flex-none`}>
            {card}
          </View>
        ) : (
          card
        );
      })}
    </View>
  );
}
