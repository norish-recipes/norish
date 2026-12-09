import type { CanonicalRecipeFilters } from "@norish/shared/contracts/filter-contract";
import type { RecipeSection } from "@norish/shared/contracts/zod/device-preferences";
import { RECIPE_SECTIONS } from "@norish/shared/contracts/zod/device-preferences";

/** What a reader can hide. An administrator can turn `timers` off for everyone, hiding the choice;
 * the stored name survives, so turning timers back on restores the reader's choice. */
export const HIDDEN_ITEMS = [
  ...RECIPE_SECTIONS,
  "favorites",
  "conversion",
  "timers",
  "ingredientIcons",
] as const;

type PreferenceItem = Exclude<(typeof HIDDEN_ITEMS)[number], RecipeSection>;

type HiddenItem = (typeof HIDDEN_ITEMS)[number];

/** Sections the Arrange panel owns; native Preferences still hides them until the sheet lands. */
export const ARRANGE_ONLY: readonly RecipeSection[] = ["ingredients", "steps", "source"];

/** Timers can be switched off for the whole deployment, which leaves nothing to offer. */
export const offeredHiddenItems = (timersEnabled: boolean): readonly HiddenItem[] =>
  HIDDEN_ITEMS.filter(
    (item) => !ARRANGE_ONLY.some((own) => own === item) && (timersEnabled || item !== "timers")
  );

/** The Hidden Items Preferences offers on web: the ones that are not sections, which the Arrange
 * panel owns. Timers can be switched off for the deployment, which leaves nothing to offer. */
export const offeredPreferenceItems = (timersEnabled: boolean): readonly PreferenceItem[] =>
  HIDDEN_ITEMS.filter(
    (item): item is PreferenceItem =>
      !RECIPE_SECTIONS.some((section) => section === item) && (timersEnabled || item !== "timers")
  );

/** `selected` is what a control ticks, in contract order; `carried` is a stored name it can't offer
 * (newer or gated off), written back as `[...chosen, ...carried]` so it is never dropped. */
export function partitionHiddenItems(
  stored: readonly string[],
  offered: readonly HiddenItem[]
): { selected: HiddenItem[]; carried: string[] } {
  const offeredNames = new Set<string>(offered);

  return {
    selected: offered.filter((item) => stored.includes(item)),
    carried: stored.filter((item) => !offeredNames.has(item)),
  };
}

export type HiddenItemVisibility = {
  showRatings: boolean;
  showFavorites: boolean;
  showConversion: boolean;
  showProvenance: boolean;
  showNutrition: boolean;
  showNotes: boolean;
  showCookbooks: boolean;
  showIngredientIcons: boolean;
};

/** A stored hidden list as visibility flags; the browser and the server's seeds read the same. */
export function hiddenItemVisibility(hidden: readonly string[]): HiddenItemVisibility {
  const shows = (item: HiddenItem) => !hidden.includes(item);

  return {
    showRatings: shows("rating"),
    showFavorites: shows("favorites"),
    showConversion: shows("conversion"),
    showProvenance: shows("provenance"),
    showNutrition: shows("nutrition"),
    showNotes: shows("notes"),
    // The recipe page's cookbooks card only. Hiding it never touches the
    // Library or its type chips.
    showCookbooks: shows("cookbooks"),
    showIngredientIcons: shows("ingredientIcons"),
  };
}

/** `filters` less a favourites or rating filter the reader hides, which stays stored; the same
 * object while none is hidden. The browser and the server's seed both apply it. */
export function withoutHiddenFilters<
  T extends Pick<CanonicalRecipeFilters, "showFavoritesOnly" | "minRating">,
>(
  filters: T,
  { showFavorites, showRatings }: Pick<HiddenItemVisibility, "showFavorites" | "showRatings">
): T {
  const hidesFavorites = !showFavorites && filters.showFavoritesOnly;
  const hidesRating = !showRatings && filters.minRating !== null;

  if (!hidesFavorites && !hidesRating) return filters;

  return {
    ...filters,
    showFavoritesOnly: hidesFavorites ? false : filters.showFavoritesOnly,
    minRating: hidesRating ? null : filters.minRating,
  };
}
