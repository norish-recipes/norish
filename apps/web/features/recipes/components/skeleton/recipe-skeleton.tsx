"use client";

import { useArrangedSections, useHiddenItemVisibility } from "@norish/shared-react/reader";

import type { RecipeSkeletonParts } from "./recipe-skeleton-parts";
import RecipeSkeletonDesktop from "./recipe-skeleton-desktop";
import RecipeSkeletonMobile from "./recipe-skeleton-mobile";

/**
 * The recipe page while it loads, in the reader's Section Order without what they hid. A shared recipe has no
 * app controls and the default order, without what they hid or its rating.
 */
export default function RecipeSkeleton({ shared = false }: { shared?: boolean }) {
  const { showFavorites } = useHiddenItemVisibility();
  const parts: RecipeSkeletonParts = {
    desktopSections: useArrangedSections("desktop", { shared }),
    phoneSections: useArrangedSections("phone", { shared }).flat(),
    showFavorites: showFavorites && !shared,
    inApp: !shared,
  };

  return (
    <>
      <div className="hidden md:block">
        <RecipeSkeletonDesktop {...parts} />
      </div>
      {/* The breakout each page gives its mobile layout, so the hero runs edge to edge. */}
      <div
        className={`-mx-4 flex w-[calc(100%+2rem)] flex-col md:hidden ${shared ? "-mt-4" : "-mt-10"}`}
      >
        <RecipeSkeletonMobile {...parts} />
      </div>
    </>
  );
}
