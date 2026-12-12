import { RecipeColumns } from "@/features/recipes/components/read-only/recipe-tabs";
import { RECIPE_HERO_CHROME_BUTTON_CLASS } from "@/features/recipes/lib/recipe-layout-constants";
import { ArrowLeftIcon, HeartIcon } from "@heroicons/react/16/solid";
import { EllipsisHorizontalIcon } from "@heroicons/react/24/outline";
import { Skeleton } from "@heroui/react";

import type { RecipeSkeletonParts } from "./recipe-skeleton-parts";
import { CookButtonPlaceholder, SkeletonSection } from "./recipe-skeleton-parts";

/** The desktop page while it loads;
 * {@link RecipeSkeleton} decides the parts. */
export default function RecipeSkeletonDesktop({ tabs, showFavorites, inApp }: RecipeSkeletonParts) {
  return (
    <div className={`hidden flex-col px-6 pb-10 md:flex ${inApp ? "" : "pt-6"}`}>
      <RecipeColumns
        header={
          <div className="space-y-5">
            <Skeleton className="h-10 w-3/4 rounded-lg" />
            {inApp && <CookButtonPlaceholder />}
          </div>
        }
        media={
          <div className="relative">
            <Skeleton className="h-[clamp(360px,42vw,520px)] w-full rounded-2xl" />
            {inApp && (
              <>
                <span className={`absolute start-4 top-4 ${RECIPE_HERO_CHROME_BUTTON_CLASS}`}>
                  <ArrowLeftIcon />
                </span>
                <div className="absolute end-4 top-4 flex gap-2">
                  {showFavorites && (
                    <span
                      className={`${RECIPE_HERO_CHROME_BUTTON_CLASS} text-muted`}
                      data-skeleton-part="favorite"
                    >
                      <HeartIcon />
                    </span>
                  )}
                  <span className={RECIPE_HERO_CHROME_BUTTON_CLASS}>
                    <EllipsisHorizontalIcon className="text-muted" />
                  </span>
                </div>
              </>
            )}
          </div>
        }
        renderSection={({ name }) => <SkeletonSection inApp={inApp} kind="desktop" name={name} />}
        page={inApp ? "app" : "shared"}
        tabs={tabs}
      />
    </div>
  );
}
