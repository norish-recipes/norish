"use client";

import { ActionButton } from "@/components/shared/action-button";
import { RatingRow } from "@/features/recipes/components/read-only/rating-row";
import {
  IngredientsCard,
  StepsCard,
  WHEN_NARROW,
  WHEN_WIDE,
} from "@/features/recipes/components/read-only/section-frame";
import { FireIcon } from "@heroicons/react/20/solid";
import { AdjustmentsHorizontalIcon } from "@heroicons/react/24/outline";
import { Button, Skeleton } from "@heroui/react";
import { useTranslations } from "next-intl";

import type { RecipeSection, RecipeTab } from "@norish/shared-react/recipes";
import type { DeviceKind } from "@norish/shared/contracts/zod/device-preferences";
import { useHiddenItemVisibility } from "@norish/shared-react/reader";
import StarRating from "@norish/ui/star-rating";

// Pieces both recipe skeletons draw. Controls are real but inert: nothing behind them has loaded.

/** Which parts a recipe skeleton draws. */
export type RecipeSkeletonParts = {
  tabs: RecipeTab[];
  showFavorites: boolean;
  showRating: boolean;
  /** The app's own page: its back link, actions, cook and add-to-groceries buttons. */
  inApp: boolean;
};

function OptionsPlaceholder() {
  return (
    <span className="bg-surface-secondary text-muted flex size-8 items-center justify-center rounded-xl">
      <AdjustmentsHorizontalIcon className="size-4" />
    </span>
  );
}

/** The rating row under the title, its stars still loading. */
export function RatingRowSkeleton({ kind }: { kind: DeviceKind }) {
  return (
    <RatingRow data-skeleton-part="rating" kind={kind}>
      <StarRating isLoading value={null} onChange={() => {}} />
    </RatingRow>
  );
}

/** Ingredient rows as the list draws them: the tick, the icon, the amount, the unit and the name. */
export function IngredientRowsSkeleton() {
  const { showIngredientIcons } = useHiddenItemVisibility();

  return (
    <div>
      {Array.from({ length: 6 }, (_, i) => (
        <div key={i} className="border-border flex items-center gap-3 border-t py-2.5">
          <Skeleton className="size-5 shrink-0 rounded-full" />
          {showIngredientIcons && <Skeleton className="size-6 shrink-0 rounded-full md:size-8" />}
          <Skeleton className="h-4 w-6 shrink-0 rounded-md" />
          <Skeleton className="h-4 w-8 shrink-0 rounded-md" />
          <Skeleton className="h-4 w-1/2 rounded-md" />
        </div>
      ))}
    </div>
  );
}

/** The real "Cook" button, inert. */
export function CookButtonPlaceholder({ className }: { className?: string }) {
  const t = useTranslations("recipes.detail");

  return (
    <div inert>
      <Button className={className} fullWidth={!className} variant="primary">
        <FireIcon className="size-5" />
        {t("cook")}
      </Button>
    </div>
  );
}

export function AddToGroceriesPlaceholder() {
  const tActions = useTranslations("common.actions");

  return (
    <div inert>
      <ActionButton fullWidth action="add">
        {tActions("add")}
      </ActionButton>
    </div>
  );
}

/** The calories, the bar and its labels while they load; the page's card draws it mid-estimate. */
export function NutritionValuesSkeleton() {
  return (
    <>
      <Skeleton className="h-12 w-32 rounded-lg" />
      <Skeleton className="h-2 w-full rounded-full" />
      <Skeleton className="h-4 w-2/3 rounded-md" />
    </>
  );
}

/** The default tab's sections; the other tabs show nothing until they are picked. */
export function SkeletonSection({
  name,
  kind,
  inApp,
}: {
  name: RecipeSection;
  kind: DeviceKind;
  inApp: boolean;
}) {
  const desktop = kind === "desktop";

  switch (name) {
    case "ingredients":
      return (
        <IngredientsCard
          controls={
            desktop ? (
              <>
                <span className={WHEN_WIDE}>
                  <Skeleton className="size-8 rounded-full" />
                </span>
                <Skeleton className="h-8 w-24 rounded-full" />
                <span className={WHEN_WIDE}>
                  <Skeleton className="h-8 w-14 rounded-full" />
                </span>
                <span className={WHEN_NARROW}>
                  <OptionsPlaceholder />
                </span>
              </>
            ) : (
              <>
                <Skeleton className="h-8 w-28 rounded-full" />
                <OptionsPlaceholder />
              </>
            )
          }
          footer={inApp ? <AddToGroceriesPlaceholder /> : null}
          kind={kind}
        >
          <IngredientRowsSkeleton />
        </IngredientsCard>
      );
    case "steps":
      return (
        <StepsCard>
          <div>
            {Array.from({ length: 4 }, (_, i) => (
              <div key={i} className="flex flex-col gap-2.5 py-3.5">
                <Skeleton className="h-9 w-16 rounded-md" />
                <div className="space-y-2">
                  <Skeleton className="h-4 w-full rounded-md" />
                  <Skeleton className="h-4 w-3/4 rounded-md" />
                </div>
              </div>
            ))}
          </div>
        </StepsCard>
      );
    case "notes":
    case "nutrition":
    case "provenance":
    case "source":
    case "cookbooks":
      return null;
  }
}
