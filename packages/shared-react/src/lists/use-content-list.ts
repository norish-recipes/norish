"use client";

import type { inferRouterInputs } from "@trpc/server";
import { useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";

import type { AppRouter } from "@norish/trpc/client";

import type { PickerKind } from "./entry-matching";
import { useConnectivity } from "../offline/react";
import { useTRPC } from "../trpc";
import { contentListView } from "./content-view";
import { useListEntries } from "./use-list-entries";

/**
 * One list of the Content page: the household's entries and the server's, searched on the fold,
 * with the unused filter. `view.state` says why nothing shows; `failed` is a first read that failed.
 */
export function useContentList(kind: PickerKind) {
  const { entries, loaded, failed, retry } = useListEntries(kind);
  const { isOffline } = useConnectivity();
  const [search, setSearch] = useState("");
  const [unusedOnly, setUnusedOnly] = useState(false);

  return {
    entries,
    loaded,
    failed,
    retry,
    offline: isOffline,
    search,
    setSearch,
    unusedOnly,
    setUnusedOnly,
    view: contentListView(kind, entries, search, unusedOnly),
  };
}

type IngredientCountInput = inferRouterInputs<AppRouter>["ingredients"]["count"];

/** How many foods the Ingredients list holds, once read: all of them, or what `narrowing` finds.
 * The last count stays while the next is read. */
export function useIngredientCount(narrowing?: IngredientCountInput) {
  const trpc = useTRPC();
  const { data } = useQuery({
    ...trpc.ingredients.count.queryOptions(narrowing),
    staleTime: 5 * 60 * 1000,
    placeholderData: keepPreviousData,
  });

  return data;
}

/** How many entries each list has, once read: the Content page's list picker shows them. */
export function useContentCounts() {
  const tags = useListEntries("tag");
  const cuisines = useListEntries("cuisine");
  const categories = useListEntries("category");
  const ingredient = useIngredientCount();

  return {
    tag: tags.loaded ? tags.entries.length : undefined,
    cuisine: cuisines.loaded ? cuisines.entries.length : undefined,
    category: categories.loaded ? categories.entries.length : undefined,
    ingredient,
  } satisfies Record<PickerKind | "ingredient", number | undefined>;
}
