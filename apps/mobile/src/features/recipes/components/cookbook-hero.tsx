import React from "react";
import { Text, View } from "react-native";
import { SharedFromMark } from "@/components/household-mark";
import { Skeleton } from "heroui-native";
import { useIntl } from "react-intl";

import type { CookbookSummaryDTO } from "@norish/shared/contracts";
import { useRights } from "@norish/shared-react/reader";

import { CookbookCover } from "./cookbook-cover";

/** A cookbook page's top: its cover under the transparent header, then its title over its recipe
 * count, under the household it is shared from, as a recipe's page names it. */
export function CookbookHero({
  cookbook,
  bleed = 0,
}: {
  cookbook: CookbookSummaryDTO;
  /** How far the cover runs on past the page's right edge, under the side bar. */
  bleed?: number;
}) {
  const intl = useIntl();
  const { sharedFrom } = useRights().of(cookbook);
  const hasPhotos = cookbook.image !== null || cookbook.coverImages.length > 0;

  return (
    <View testID="cookbook-hero">
      <View className="h-[300px]" style={{ marginRight: -bleed }}>
        <CookbookCover
          className={`h-[300px] w-full ${hasPhotos ? "" : "pb-10"}`}
          cookbook={cookbook}
          iconSize={56}
        />
        {/* The cover's last 58% fades into the page, so the title sits on the ground. */}
        <View
          className="to-background from-background/0 absolute inset-x-0 bottom-0 h-[174px] bg-linear-to-b"
          pointerEvents="none"
        />
      </View>
      <View className="-mt-[46px] items-center gap-1 px-5">
        {sharedFrom ? <SharedFromMark inline household={sharedFrom} /> : null}
        <Text
          accessibilityRole="header"
          className="text-foreground text-center text-[32px] leading-[38px] font-semibold tracking-[-0.7px]"
          testID="cookbook-title"
        >
          {cookbook.title}
        </Text>
        <Text className="text-muted text-[15px]" testID="cookbook-count">
          {intl.formatMessage(
            { id: "recipes.cookbooks.recipeCount" },
            { count: cookbook.memberCount }
          )}
        </Text>
      </View>
    </View>
  );
}

/** The hero's shell while the cookbook loads: the cover's ground, the title and the count as bars. */
export function CookbookHeroSkeleton({ bleed = 0 }: { bleed?: number }) {
  return (
    <View testID="cookbook-hero-skeleton">
      <Skeleton className="h-[300px] rounded-none" style={{ marginRight: -bleed }} />
      <View className="-mt-[46px] items-center gap-2 px-5">
        <Skeleton className="h-[38px] w-60 rounded-lg" />
        <Skeleton className="h-[18px] w-20 rounded-md" />
      </View>
    </View>
  );
}
