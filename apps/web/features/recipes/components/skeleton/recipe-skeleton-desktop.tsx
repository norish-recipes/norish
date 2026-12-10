import { RecipeColumns } from "@/features/recipes/components/read-only/recipe-tabs";
import { ArrowLeftIcon, HeartIcon } from "@heroicons/react/16/solid";
import { EllipsisHorizontalIcon } from "@heroicons/react/24/outline";
import { Skeleton } from "@heroui/react";

import type { RecipeSkeletonParts } from "./recipe-skeleton-parts";
import { CookButtonPlaceholder, RatingRowSkeleton, SkeletonSection } from "./recipe-skeleton-parts";

/**
 * The desktop page while it loads;
 * {@link RecipeSkeleton} decides the parts.
 */
export default function RecipeSkeletonDesktop({
  tabs,
  showFavorites,
  showRating,
  inApp,
}: RecipeSkeletonParts) {
  return (
    <div className={`hidden flex-col space-y-6 px-6 pb-10 md:flex ${inApp ? "" : "pt-6"}`}>
      {inApp && (
        <div className="text-muted flex h-6 w-fit items-center gap-1">
          <ArrowLeftIcon className="h-4 w-4" />
          <Skeleton className="h-4 w-28 rounded-md" />
        </div>
      )}

      <RecipeColumns
        header={
          <div className="space-y-5">
            <div className="flex items-start justify-between gap-4">
              <Skeleton className="h-10 w-3/4 rounded-lg" />
              {inApp && (
                <span className="text-muted flex size-8 shrink-0 items-center justify-center">
                  <EllipsisHorizontalIcon className="h-5 w-5" />
                </span>
              )}
            </div>
            {showRating && <RatingRowSkeleton kind="desktop" />}
            {inApp && <CookButtonPlaceholder />}
          </div>
        }
        media={
          <div className="relative">
            <Skeleton className="h-[clamp(360px,42vw,520px)] w-full rounded-2xl" />
            {showFavorites && (
              <span className="bg-surface text-muted absolute end-4 top-4 flex size-10 items-center justify-center rounded-full shadow-md">
                <HeartIcon className="size-5" />
              </span>
            )}
          </div>
        }
        renderSection={(name) => <SkeletonSection inApp={inApp} kind="desktop" name={name} />}
        stickyClassName=""
        tabs={tabs}
      />
    </div>
  );
}
