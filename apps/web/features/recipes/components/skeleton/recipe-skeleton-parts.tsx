"use client";

import { ActionButton } from "@/components/shared/action-button";
import { FireIcon } from "@heroicons/react/20/solid";
import { AdjustmentsHorizontalIcon } from "@heroicons/react/24/outline";
import { Button, Card, Skeleton } from "@heroui/react";
import { useTranslations } from "next-intl";

import type { DeviceKind, RecipeSection } from "@norish/shared/contracts/zod/device-preferences";
import { useHiddenItemVisibility } from "@norish/shared-react/reader";
import StarRating from "@norish/ui/star-rating";

// Pieces both recipe skeletons draw. Controls are real but inert: nothing behind them has loaded.

/** Which parts a recipe skeleton draws: the Recipe Sections per layout, in the reader's order. */
export type RecipeSkeletonParts = {
  /** The desktop's `[left, right]` columns. */
  desktopSections: RecipeSection[][];
  /** The phone's one list. */
  phoneSections: RecipeSection[];
  showFavorites: boolean;
  /** The app's own page: its back link, actions, cook and add-to-groceries buttons. */
  inApp: boolean;
};

/** Ingredient rows as the list draws them: the tick, the icon and the line. */
export function IngredientRowsSkeleton() {
  const { showIngredientIcons } = useHiddenItemVisibility();

  return (
    <div>
      {Array.from({ length: 6 }, (_, i) => (
        <div key={i} className="flex items-center gap-3 py-3">
          <Skeleton className="size-5 shrink-0 rounded-full" />
          {showIngredientIcons && <Skeleton className="size-6 shrink-0 rounded-full md:size-8" />}
          <Skeleton className="h-4 w-2/3 rounded-md" />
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

export function NutritionCardSkeleton() {
  const t = useTranslations("recipes.nutrition");

  return (
    <Card className="rounded-2xl" data-skeleton-part="nutrition">
      <Card.Content className="p-5">
        <div className="mb-3 flex items-center justify-between gap-2">
          <h2 className="text-lg font-semibold">{t("title")}</h2>
          <Skeleton className="h-8 w-24 rounded-full" />
        </div>
        <div className="flex items-center gap-5">
          <Skeleton className="size-32 shrink-0 rounded-full" />
          <div className="flex-1 space-y-3">
            {Array.from({ length: 4 }, (_, i) => (
              <div key={i} className="flex items-center justify-between">
                <Skeleton className="h-4 w-16 rounded-md" />
                <Skeleton className="h-4 w-12 rounded-md" />
              </div>
            ))}
          </div>
        </div>
      </Card.Content>
    </Card>
  );
}

/** The rating prompt and its stars, as the page draws them while the rating loads. */
export function RatingPlaceholder({ className }: { className: string }) {
  const t = useTranslations("recipes.detail");

  return (
    <div className={className} data-skeleton-part="rating">
      <p className="text-muted font-medium">{t("ratingPrompt")}</p>
      <StarRating isLoading value={null} onChange={() => {}} />
    </div>
  );
}

/** The sections the page knows before it loads; the rest have no shape to draw until it has. */
export function SkeletonSection({
  name,
  layout,
  inApp,
}: {
  name: RecipeSection;
  layout: DeviceKind;
  inApp: boolean;
}) {
  const t = useTranslations("recipes.detail");
  const desktop = layout === "desktop";

  switch (name) {
    case "ingredients":
      return (
        <Card className="rounded-2xl">
          <Card.Content className={`space-y-4 ${desktop ? "p-6" : "p-5"}`}>
            <div
              className={
                desktop
                  ? "flex flex-col justify-between gap-4 xl:flex-row xl:items-center"
                  : "flex items-center justify-between gap-2"
              }
            >
              <h2 className="text-lg font-semibold">{t("ingredients")}</h2>
              {desktop ? (
                <div className="flex flex-wrap items-center gap-2">
                  <Skeleton className="size-8 rounded-full" />
                  <Skeleton className="h-8 w-24 rounded-full" />
                  <Skeleton className="h-8 w-14 rounded-full" />
                </div>
              ) : (
                <div className="flex shrink-0 items-center gap-1">
                  <Skeleton className="h-8 w-28 rounded-full" />
                  <span className="bg-surface-secondary text-muted flex size-8 items-center justify-center rounded-xl">
                    <AdjustmentsHorizontalIcon className="size-4" />
                  </span>
                </div>
              )}
            </div>
            <IngredientRowsSkeleton />
            {inApp && <AddToGroceriesPlaceholder />}
          </Card.Content>
        </Card>
      );
    case "steps": {
      const rows = Array.from({ length: 4 }, (_, i) => (
        <div key={i} className={desktop ? "flex gap-4 px-3 py-2" : "flex gap-3"}>
          <Skeleton className={`shrink-0 rounded-full ${desktop ? "size-8" : "size-6"}`} />
          <div className="flex-1 space-y-2">
            <Skeleton className="h-4 w-full rounded-md" />
            <Skeleton className="h-4 w-3/4 rounded-md" />
          </div>
        </div>
      ));

      return (
        <Card className="rounded-2xl">
          {desktop ? (
            <>
              <Card.Header className="flex-row items-center justify-between px-6 pt-6 text-left">
                <h2 className="text-lg font-semibold">{t("steps")}</h2>
              </Card.Header>
              <Card.Content className="space-y-4 px-3 pt-2 pb-0">{rows}</Card.Content>
            </>
          ) : (
            <Card.Content className="space-y-4 p-5">
              <h2 className="text-lg font-semibold">{t("steps")}</h2>
              {rows}
            </Card.Content>
          )}
        </Card>
      );
    }
    case "nutrition":
      return <NutritionCardSkeleton />;
    case "rating":
      return (
        <Card className="rounded-2xl">
          <RatingPlaceholder className="flex flex-col items-center gap-4 p-5" />
        </Card>
      );
    case "notes":
    case "cookbooks":
    case "provenance":
    case "source":
      return null;
  }
}
