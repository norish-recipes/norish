"use client";

import { ActionButton } from "@/components/shared/action-button";
import {
  IngredientsCard,
  SectionFrame,
  StepsCard,
} from "@/features/recipes/components/read-only/section-frame";
import { FireIcon } from "@heroicons/react/20/solid";
import { AdjustmentsHorizontalIcon } from "@heroicons/react/24/outline";
import { Button, Skeleton } from "@heroui/react";
import { useTranslations } from "next-intl";

import type { DeviceKind, RecipeSection } from "@norish/shared/contracts/zod/device-preferences";
import { useHiddenItemVisibility } from "@norish/shared-react/reader";
import StarRating from "@norish/ui/star-rating";

// Pieces both recipe skeletons draw. Controls are real but inert: nothing behind them has loaded.

/** Which parts a recipe skeleton draws: the Recipe Sections per device, in the reader's order. */
export type RecipeSkeletonParts = {
  /** The desktop's `[left, right]` columns. */
  desktopSections: RecipeSection[][];
  /** The phone's one list. */
  phoneSections: RecipeSection[];
  showFavorites: boolean;
  /** The app's own page: its back link, actions, cook and add-to-groceries buttons. */
  inApp: boolean;
};

/** Ingredient rows as the list draws them: the tick, the icon, the name and the amount. */
export function IngredientRowsSkeleton() {
  const { showIngredientIcons } = useHiddenItemVisibility();

  return (
    <div>
      {Array.from({ length: 6 }, (_, i) => (
        <div key={i} className="border-border flex items-center gap-3 border-t py-2.5">
          <Skeleton className="size-5 shrink-0 rounded-full" />
          {showIngredientIcons && <Skeleton className="size-6 shrink-0 rounded-full md:size-8" />}
          <Skeleton className="h-4 w-1/2 rounded-md" />
          <Skeleton className="ml-auto h-4 w-12 rounded-md" />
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

export function NutritionCardSkeleton() {
  const t = useTranslations("recipes.nutrition");

  return (
    <SectionFrame
      action={<Skeleton className="h-8 w-24 rounded-full" />}
      part="nutrition"
      title={t("title")}
    >
      <div className="flex flex-col gap-4">
        <NutritionValuesSkeleton />
        <div className="border-border flex min-h-11 items-center border-t text-sm font-medium">
          {t("details")}
        </div>
      </div>
    </SectionFrame>
  );
}

/** The sections the page knows before it loads; the rest have no shape to draw until it has. */
export function SkeletonSection({
  name,
  kind,
  inApp,
}: {
  name: RecipeSection;
  kind: DeviceKind;
  inApp: boolean;
}) {
  const tRecipes = useTranslations("recipes");
  const desktop = kind === "desktop";

  switch (name) {
    case "ingredients":
      return (
        <IngredientsCard
          controls={
            desktop ? (
              <>
                <Skeleton className="size-8 rounded-full" />
                <Skeleton className="h-8 w-24 rounded-full" />
                <Skeleton className="h-8 w-14 rounded-full" />
              </>
            ) : (
              <>
                <Skeleton className="h-8 w-28 rounded-full" />
                <span className="bg-surface-secondary text-muted flex size-8 items-center justify-center rounded-xl">
                  <AdjustmentsHorizontalIcon className="size-4" />
                </span>
              </>
            )
          }
          kind={kind}
        >
          <IngredientRowsSkeleton />
          {inApp && <AddToGroceriesPlaceholder />}
        </IngredientsCard>
      );
    case "steps":
      return (
        <StepsCard>
          <div>
            {Array.from({ length: 4 }, (_, i) => (
              <div key={i} className="border-border flex gap-2.5 border-t py-4 first:border-t-0">
                <Skeleton className="h-7 w-5 shrink-0 rounded-md" />
                <div className="flex-1 space-y-2 pt-1.5">
                  <Skeleton className="h-4 w-full rounded-md" />
                  <Skeleton className="h-4 w-3/4 rounded-md" />
                </div>
              </div>
            ))}
          </div>
        </StepsCard>
      );
    case "nutrition":
      return <NutritionCardSkeleton />;
    case "rating":
      return (
        <SectionFrame
          action={<StarRating isLoading value={null} onChange={() => {}} />}
          part="rating"
          title={tRecipes("arrange.sections.rating")}
        />
      );
    case "notes":
    case "cookbooks":
    case "provenance":
    case "source":
      return null;
  }
}
