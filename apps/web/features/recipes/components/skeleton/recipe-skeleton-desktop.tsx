import { ArrowLeftIcon, HeartIcon } from "@heroicons/react/16/solid";
import { EllipsisHorizontalIcon } from "@heroicons/react/24/outline";
import { Card, Skeleton } from "@heroui/react";

import type { RecipeSkeletonParts } from "./recipe-skeleton-parts";
import { CookButtonPlaceholder, SkeletonSection } from "./recipe-skeleton-parts";

/**
 * The desktop page while it loads, in the reader's order;
 * {@link RecipeSkeleton} decides the parts.
 */
export default function RecipeSkeletonDesktop({
  desktopSections,
  showFavorites,
  inApp,
}: RecipeSkeletonParts) {
  const [left = [], right = []] = desktopSections;

  return (
    <div className={`hidden flex-col space-y-6 px-6 pb-10 md:flex ${inApp ? "" : "pt-6"}`}>
      {inApp && (
        <div className="text-muted flex h-6 w-fit items-center gap-1">
          <ArrowLeftIcon className="h-4 w-4" />
          <Skeleton className="h-4 w-28 rounded-md" />
        </div>
      )}

      <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-5">
        <div className="flex flex-col gap-6 md:col-span-1 lg:col-span-2">
          <Card className="rounded-2xl">
            <Card.Content className="space-y-5 p-6">
              <div className="flex items-start justify-between gap-4">
                <Skeleton className="h-8 w-3/4 rounded-lg" />
                {inApp && (
                  <span className="text-muted flex size-8 shrink-0 items-center justify-center">
                    <EllipsisHorizontalIcon className="h-5 w-5" />
                  </span>
                )}
              </div>
              {inApp && (
                <div className="pt-2">
                  <CookButtonPlaceholder />
                </div>
              )}
            </Card.Content>
          </Card>

          {left.map((name) => (
            <SkeletonSection key={name} inApp={inApp} layout="desktop" name={name} />
          ))}
        </div>

        <div className="flex flex-col gap-6 md:col-span-1 lg:col-span-3">
          <div className="relative">
            <Skeleton className="h-[clamp(360px,42vw,520px)] w-full rounded-2xl" />
            {showFavorites && (
              <span className="bg-surface text-muted absolute top-4 right-4 flex size-10 items-center justify-center rounded-full shadow-md">
                <HeartIcon className="size-5" />
              </span>
            )}
          </div>

          {right.map((name) => (
            <SkeletonSection key={name} inApp={inApp} layout="desktop" name={name} />
          ))}
        </div>
      </div>
    </div>
  );
}
