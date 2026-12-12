import type { ReactNode } from "react";
import React from "react";
import { PageActionBarItem } from "@/components/side-bar-items";
import { TabRootHeader } from "@/components/tab-root-header";
import { libraryAction } from "@/lib/page-action";
import { useTabScroll } from "@/lib/use-tab-scroll";
import { useWindowLayout } from "@/lib/window-layout";

import type { LibraryGridItem } from "@norish/shared-react/recipes";
import {
  libraryGridItems,
  useLibraryFilters,
  useLibraryList,
  usePendingRecipesQuery,
} from "@norish/shared-react/recipes";

import type { CardContext } from "./library-cards";
import { CookbookCard } from "./cookbook-card";
import { LibraryCards } from "./library-cards";
import { LibraryHeader, useFiltersItem } from "./library-header";
import { CookbooksEmpty, LibraryEmpty } from "./library-states";
import { PendingCard } from "./pending-card";
import { RecipeCard } from "./recipe-card";

/** The fade over the Recipes tab's list: taller at rest than once scrolled. */
const LIST_FADE_HEIGHT = { rest: 190, scrolled: 120 };

/** The Recipes tab with its title on the bar's line, Filters and the avatar in the bar: `header`
 * (Today), then imports, recipes and cookbooks as one paged list. */
export function LibraryList({
  title,
  header,
  testID,
}: {
  title: string;
  header?: ReactNode;
  testID?: string;
}) {
  const filters = useLibraryFilters((state) => state.filters);
  const filtersItem = useFiltersItem();
  const scroll = useTabScroll();
  // The tall rest fade would wash out the one row of cards the Duo shows unfolded.
  const { unfolded } = useWindowLayout();
  const { pendingRecipes, pendingRecipeIds } = usePendingRecipesQuery();
  const { items, isLoading, isFetchingNextPage, loadMore } = useLibraryList();
  const rows = libraryGridItems(items, pendingRecipeIds, filters.libraryType);

  const renderCard = (
    item: LibraryGridItem,
    { variant, actions, allergies, isFavorite }: CardContext
  ) =>
    item.kind === "recipe" ? (
      <RecipeCard
        actions={actions}
        allergies={allergies}
        isFavorite={isFavorite(item.recipe.id)}
        recipe={item.recipe}
        variant={variant}
      />
    ) : item.kind === "cookbook" ? (
      <CookbookCard
        actions={actions}
        allergies={allergies}
        cookbook={item.cookbook}
        variant={variant}
      />
    ) : (
      <PendingCard
        id={item.id}
        url={pendingRecipes.find((pending) => pending.recipeId === item.id)?.url}
        variant={variant}
      />
    );

  return (
    <>
      <LibraryCards
        empty={filters.libraryType === "cookbooks" ? <CookbooksEmpty /> : <LibraryEmpty />}
        fadeHeight={unfolded ? LIST_FADE_HEIGHT.scrolled : LIST_FADE_HEIGHT}
        header={
          <>
            <TabRootHeader items={[filtersItem]} offset={scroll.offset} title={title} />
            {header}
            <LibraryHeader />
          </>
        }
        insets="automatic"
        isFetchingNextPage={isFetchingNextPage}
        isLoading={isLoading}
        renderCard={renderCard}
        rowKey={(row) => `${row.kind}-${row.id}`}
        rows={rows}
        scroll={scroll}
        testID={testID}
        onEndReached={loadMore}
      />
      {/* Out of the list header, which scrolls: the pill stays at the screen's corner. */}
      <PageActionBarItem action={libraryAction(filters.libraryType)} />
    </>
  );
}
