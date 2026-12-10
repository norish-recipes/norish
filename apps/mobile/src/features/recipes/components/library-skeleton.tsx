import React from "react";
import { View } from "react-native";
import { useWindowLayout } from "@/lib/window-layout";
import { Skeleton } from "heroui-native";

import type { RecipeViewMode } from "@norish/shared/contracts/zod/device-preferences";

import { cellSpacing, libraryColumns } from "../utils/card-grid";

/** The Library's loading state: placeholders the size of its cards, in the cells it will draw. */
export function LibrarySkeleton({ variant }: { variant: RecipeViewMode }) {
  const { unfolded } = useWindowLayout();
  const columns = libraryColumns(variant, unfolded);

  return (
    <View className="flex-row flex-wrap" testID="library-skeleton">
      {Array.from({ length: unfolded ? 8 : 6 }, (_, index) => (
        <View key={index} className="pb-3" style={{ width: `${100 / columns}%` }}>
          <View style={cellSpacing(index % columns, columns)}>
            <Skeleton
              className={
                variant === "grid"
                  ? "h-[286px] w-full rounded-3xl"
                  : "h-[116px] w-full rounded-[20px]"
              }
            />
          </View>
        </View>
      ))}
    </View>
  );
}
