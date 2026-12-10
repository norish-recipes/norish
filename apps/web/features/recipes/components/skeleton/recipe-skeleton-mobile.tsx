import { RecipeTabs } from "@/features/recipes/components/read-only/recipe-tabs";
import {
  MOBILE_RECIPE_MEDIA_HEIGHT_STYLE,
  RECIPE_HERO_CHROME_BUTTON_CLASS,
  RECIPE_HERO_CHROME_OFFSET_CLASS,
} from "@/features/recipes/lib/recipe-layout-constants";
import { useFloatingDock } from "@/hooks/use-floating-dock";
import { ArrowLeftIcon, HeartIcon } from "@heroicons/react/16/solid";
import { EllipsisHorizontalIcon } from "@heroicons/react/24/outline";
import { Skeleton } from "@heroui/react";
import { motion } from "motion/react";

import {
  cssFloatingDockContentClearance,
  cssFloatingDockPill,
} from "@norish/web/config/css-tokens";

import type { RecipeSkeletonParts } from "./recipe-skeleton-parts";
import { CookButtonPlaceholder, RatingRowSkeleton, SkeletonSection } from "./recipe-skeleton-parts";

/** The page's floating cook pill, where the page keeps it. */
function CookPillPlaceholder() {
  const dock = useFloatingDock({ align: "start", hideWithNav: true });

  return (
    <motion.div
      animate={dock.animate}
      className={`${dock.className} z-50`}
      style={dock.style}
      transition={dock.transition}
    >
      <CookButtonPlaceholder className={`shadow-xl ${cssFloatingDockPill}`} />
    </motion.div>
  );
}

/**
 * The phone page while it loads, without its header lines;
 * {@link RecipeSkeleton} decides the parts.
 */
export default function RecipeSkeletonMobile({
  tabs,
  showFavorites,
  showRating,
  inApp,
}: RecipeSkeletonParts) {
  return (
    <div
      className="flex w-full flex-col"
      style={inApp ? { marginTop: "calc(-1.5rem - env(safe-area-inset-top))" } : undefined}
    >
      {/* The hero as recipe-page-mobile.tsx draws it: edge to edge, fading into the page. */}
      <div className="relative w-full" style={{ height: MOBILE_RECIPE_MEDIA_HEIGHT_STYLE }}>
        <Skeleton className="h-full w-full rounded-none" />
        {inApp && (
          <>
            <div className={`absolute start-4 top-4 ${RECIPE_HERO_CHROME_OFFSET_CLASS}`}>
              <span className={RECIPE_HERO_CHROME_BUTTON_CLASS}>
                <ArrowLeftIcon />
              </span>
            </div>
            <div className={`absolute end-4 top-4 flex gap-2 ${RECIPE_HERO_CHROME_OFFSET_CLASS}`}>
              {showFavorites && (
                <span className={`${RECIPE_HERO_CHROME_BUTTON_CLASS} text-muted`}>
                  <HeartIcon />
                </span>
              )}
              <span className={RECIPE_HERO_CHROME_BUTTON_CLASS}>
                <EllipsisHorizontalIcon className="text-muted" />
              </span>
            </div>
          </>
        )}
        <div
          aria-hidden
          className="from-background via-background/45 pointer-events-none absolute inset-x-0 bottom-0 h-3/5 bg-gradient-to-t from-20% via-55% to-transparent"
        />
      </div>

      <div
        className={`relative z-10 -mt-24 flex flex-col gap-4 px-4 ${inApp ? "" : "pb-6"}`}
        style={inApp ? { paddingBottom: cssFloatingDockContentClearance } : undefined}
      >
        <div className="flex justify-center py-0.5">
          <Skeleton className="h-8 w-3/4 rounded-lg" />
        </div>

        {showRating && <RatingRowSkeleton kind="phone" />}

        <RecipeTabs
          renderSection={(name) => <SkeletonSection inApp={inApp} kind="phone" name={name} />}
          tabs={tabs}
        />
      </div>

      {inApp && <CookPillPlaceholder />}
    </div>
  );
}
