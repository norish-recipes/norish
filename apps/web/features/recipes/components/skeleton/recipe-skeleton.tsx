"use client";

import { sharedPageSections } from "@/features/recipes/lib/shared-page-sections";

import { useArrangedSections, useHiddenItemVisibility } from "@norish/shared-react/reader";

import type { RecipeSkeletonParts } from "./recipe-skeleton-parts";
import RecipeSkeletonDesktop from "./recipe-skeleton-desktop";
import RecipeSkeletonMobile from "./recipe-skeleton-mobile";

/**
 * The recipe page while it loads, in the reader's Section Order without what they hid. A shared recipe has no
 * app controls, always shows its nutrition and never its rating.
 */
export default function RecipeSkeleton({ shared = false }: { shared?: boolean }) {
  const { showFavorites } = useHiddenItemVisibility();
  const desktop = useArrangedSections("desktop");
  const phone = useArrangedSections("phone");
  const parts: RecipeSkeletonParts = shared
    ? {
        desktopSections: sharedPageSections("desktop"),
        phoneSections: sharedPageSections("phone").flat(),
        showFavorites: false,
        inApp: false,
      }
    : { desktopSections: desktop, phoneSections: phone.flat(), showFavorites, inApp: true };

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
