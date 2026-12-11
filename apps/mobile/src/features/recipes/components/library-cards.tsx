import type { CardActions } from "@/hooks/use-card-actions";
import type { TabScroll } from "@/lib/use-tab-scroll";
import type { ReactElement } from "react";
import React from "react";
import { useCardActions } from "@/hooks/use-card-actions";

import type { CookbookSummaryDTO } from "@norish/shared/contracts";
import type { RecipeViewMode } from "@norish/shared/contracts/zod/device-preferences";
import { useDevicePreference } from "@norish/shared-react/reader";
import {
  useAppliedLibraryFilters,
  useLibraryCards,
  useLibraryFilters,
} from "@norish/shared-react/recipes";
import { hasAppliedRecipeFilters } from "@norish/shared/contracts/filter-contract";

import type { FadeHeight } from "./card-list";
import { CardList } from "./card-list";
import { LibrarySkeleton } from "./library-skeleton";
import { LibraryNoResults } from "./library-states";

/** What a card is drawn and acted on with. */
export type CardContext = {
  variant: RecipeViewMode;
  actions: CardActions;
  allergies: string[];
  isFavorite: (recipeId: string) => boolean;
};

/**
 * The Library's cards, the Recipes tab's and a cookbook page's: skeleton while loading, no results
 * with Clear filters once filters match nothing, else `empty`. `cookbook` is the one the cards are in.
 */
export function LibraryCards<Row>({
  rows,
  isLoading,
  isFetchingNextPage,
  header,
  empty,
  noResults,
  cookbook,
  rowKey,
  renderCard,
  onEndReached,
  fadeHeight,
  insets,
  scroll,
  bottomInset,
  underSideBar,
  testID,
  variant: forced,
}: {
  rows: Row[];
  isLoading: boolean;
  isFetchingNextPage: boolean;
  header: ReactElement;
  /** What shows when nothing is loading, no filter is on and there is no row. */
  empty?: ReactElement;
  /** Replaces the Clear filters card, for a list whose text is not a filter, as Search's. */
  noResults?: ReactElement;
  cookbook?: CookbookSummaryDTO;
  rowKey: (row: Row) => string;
  renderCard: (row: Row, context: CardContext) => ReactElement;
  onEndReached: () => void;
  fadeHeight: FadeHeight;
  insets?: "automatic" | "never";
  scroll: TabScroll;
  /** Where the list ends, up from the bottom, in place of the tab bar's. */
  bottomInset?: number;
  underSideBar?: boolean;
  testID?: string;
  /** Draws the cards in this view instead of the reader's Library view. */
  variant?: RecipeViewMode;
}) {
  const [preferred] = useDevicePreference("recipeViewMode");
  const variant = forced ?? preferred;
  const filters = useLibraryFilters((state) => state.filters);
  const clearFilters = useLibraryFilters((state) => state.clearFilters);
  const applied = useAppliedLibraryFilters();
  const { isFavorite, allergies } = useLibraryCards();
  const actions = useCardActions(cookbook);

  return (
    <CardList
      empty={
        isLoading ? (
          <LibrarySkeleton variant={variant} />
        ) : noResults ? (
          noResults
        ) : hasAppliedRecipeFilters(applied) ? (
          <LibraryNoResults onClear={clearFilters} />
        ) : (
          empty
        )
      }
      bottomInset={bottomInset}
      fadeHeight={fadeHeight}
      header={header}
      insets={insets}
      isFetchingNextPage={isFetchingNextPage}
      query={filters}
      renderCard={(row, shown) =>
        renderCard(row, { variant: shown, actions, allergies, isFavorite })
      }
      rowKey={rowKey}
      rows={isLoading ? [] : rows}
      scroll={scroll}
      testID={testID}
      underSideBar={underSideBar}
      variant={variant}
      onEndReached={onEndReached}
    />
  );
}
