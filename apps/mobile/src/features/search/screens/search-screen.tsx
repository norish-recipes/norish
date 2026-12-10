import type { HeaderItem } from "@/lib/header-item";
import type { RecipeResultsProps } from "@/lib/recipe-results-props";
import type { ComponentType } from "react";
import React from "react";
import { View } from "react-native";
import { FiltersButton } from "@/components/filters-button";
import { TabRootHeader } from "@/components/tab-root-header";
import { useSearchConfirmed } from "@/lib/search-session";
import { useTabScroll } from "@/lib/use-tab-scroll";
import { useWindowLayout } from "@/lib/window-layout";
import { Stack } from "expo-router";
import { useIntl } from "react-intl";

import { useLibraryFilters } from "@norish/shared-react/recipes";

import { Discover } from "../components/discover";
import { SearchFailed, SearchNoResults, SearchOffline } from "../components/no-results";
import { ChipRow, RecipeCount } from "../components/results-chrome";
import { ScopeRow } from "../components/scope-row";
import { TypingSuggestions } from "../components/typing-suggestions";
import { useKeyboardHeight } from "../hooks/use-keyboard-height";
import { useNarrowTo } from "../hooks/use-narrow-to";
import { useSearchField } from "../hooks/use-search-field";
import { useSearchFilters } from "../hooks/use-search-filters";
import { useSearchResults } from "../hooks/use-search-results";
import { useTypingSuggestions } from "../hooks/use-typing-suggestions";
import { filterChips } from "../utils/search-chips";
import { ALL_SCOPE, isScopeNarrowed } from "../utils/search-scope";
import { noResultsVariant, showsScope } from "../utils/search-state";

/** Search: the field in the tab bar, its Search Scope while it is focused or has text, and Results once confirmed.
 * `Results` is the Recipes feature's card list, which the route file hands in. */
export function SearchScreen({ Results }: { Results: ComponentType<RecipeResultsProps> }) {
  const intl = useIntl();
  const [barRef, field] = useSearchField();
  const scroll = useTabScroll();
  // On the Duo the scope shows before typing too, and the count sits beside the sort chip.
  const { searchFieldFloats, searchListEnd } = useWindowLayout();
  const bottomInset = searchListEnd(useKeyboardHeight()) ?? undefined;
  const confirmed = useSearchConfirmed();
  const filters = useSearchFilters();
  const chips = filterChips(filters);
  const setFilters = useLibraryFilters((state) => state.setFilters);
  const clearFilters = useLibraryFilters((state) => state.clearFilters);
  const { list, view, loading, pending } = useSearchResults({
    text: field.text,
    confirmed,
    hasChips: chips.length > 0,
    focused: field.focused,
  });
  const typing = useTypingSuggestions(field.text, view === "typing");
  const narrowTo = useNarrowTo(field.narrowed);
  const chipCount = chips.length;
  const funnel: HeaderItem = {
    type: "custom",
    element: (
      <FiltersButton
        count={chipCount}
        label={
          chipCount > 0
            ? intl.formatMessage({ id: "recipes.search.filtersOn" }, { count: chipCount })
            : intl.formatMessage({ id: "common.filters.title" })
        }
        testID="search-filters-button"
      />
    ),
    hidesSharedBackground: true,
  };

  const noResults =
    view === "offline" ? (
      <SearchOffline />
    ) : view === "failed" ? (
      <SearchFailed />
    ) : (
      <SearchNoResults
        text={field.text.trim()}
        variant={noResultsVariant(chips.length > 0, isScopeNarrowed(filters.searchFields))}
        onClearFilters={clearFilters}
        onSearchAllFields={() => setFilters({ searchFields: [...ALL_SCOPE] })}
      />
    );
  const count =
    view === "results" && !loading && !pending ? (
      <RecipeCount count={list.total} inline={searchFieldFloats} />
    ) : null;
  const showsList =
    view === "results" || view === "none" || view === "offline" || view === "failed";

  return (
    <>
      <TabRootHeader
        items={[funnel]}
        offset={scroll.offset}
        title={intl.formatMessage({ id: "common.actions.search" })}
      />
      <Stack.SearchBar
        ref={barRef}
        hideNavigationBar={false}
        placeholder={intl.formatMessage({ id: "recipes.dashboard.searchRecipesPlaceholder" })}
        placement="automatic"
        onBlur={field.onBlur}
        onCancelButtonPress={field.onCancelButtonPress}
        onChangeText={field.onChangeText}
        onClose={field.onClose}
        onFocus={field.onFocus}
        onOpen={field.onOpen}
        onSearchButtonPress={field.onSearchButtonPress}
      />
      {showsList ? (
        <Results
          header={
            <View className={searchFieldFloats ? "pt-2 pb-3" : "pt-2"}>
              <ChipRow chips={chips} trailing={searchFieldFloats ? count : undefined} />
              {searchFieldFloats ? null : count}
            </View>
          }
          bottomInset={bottomInset}
          isFetchingNextPage={list.isFetchingNextPage}
          isLoading={loading}
          matches={{ byId: list.matches, search: filters.rawInput.trim() }}
          noResults={pending ? <View /> : noResults}
          recipes={list.recipes}
          scroll={scroll}
          testID="search-results"
          onEndReached={list.loadMore}
        />
      ) : view === "typing" ? (
        <TypingSuggestions
          bottomInset={bottomInset}
          loading={typing.loading}
          narrowRows={typing.narrowRows}
          recipes={typing.recipes}
          scroll={scroll}
          searchWords={typing.asked}
          text={field.text}
          onConfirm={field.confirm}
          onFill={field.edit}
          onNarrow={narrowTo}
        />
      ) : (
        <Discover
          bottomInset={bottomInset}
          focused={field.focused}
          scroll={scroll}
          onEdit={field.edit}
          onPicked={field.blur}
          onRun={field.run}
        />
      )}
      <ScopeRow visible={searchFieldFloats || showsScope(field.focused, field.text)} />
    </>
  );
}
