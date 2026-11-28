"use client";

import type { QueryClient, QueryKey } from "@tanstack/react-query";
import { useQueryClient } from "@tanstack/react-query";

import type { FullRecipeDTO, RecipeDashboardDTO } from "@norish/shared/contracts";
import type { LibraryListInput } from "@norish/shared/contracts/list-queries";
import type { EventName, PayloadOf } from "@norish/shared/contracts/realtime/catalogue";
import type { RecipesRealtime } from "@norish/shared/contracts/realtime/recipes";
import type { RecipeEnrichmentKind } from "@norish/shared/lib/recipe-enrichment";
import {
  NO_RECIPE_FOUND_REASON,
  NOT_A_RECIPE_REASON,
  PRIVATE_ADDRESS_REASON,
} from "@norish/shared/contracts/realtime/recipes";
import { patchDashboardRecipeFromFull } from "@norish/shared/contracts/zod";

import type { InfiniteLibraryData, InfiniteRecipeData } from "./library-cache";
import { olderThanHeld } from "../offline/version-order";
import { usePlatform } from "../platform/platform";
import { normalizePermissionsData, selectAllows } from "../reader";
import { rereadInWindow, useRealtimeSubscription } from "../realtime/use-realtime-subscription";
import { useTRPC } from "../trpc";
import {
  applyRecipeUpdateToLibrary,
  isSearchRead,
  libraryInputNarrows,
  libraryQueryHolds,
} from "./library-cache";
import { useRecipeSelection } from "./selection-store";
import { removeRecipesFromLists, useRecipesCacheHelpers } from "./use-recipes-cache";

type Payload<E extends EventName<RecipesRealtime>> = PayloadOf<RecipesRealtime, E>;

/** The server reasons a person can act on, each with its translation. */
const TRANSLATED_REASONS: Record<string, string> = {
  [NOT_A_RECIPE_REASON]: "recipes.toasts.notARecipe",
  [NO_RECIPE_FOUND_REASON]: "recipes.toasts.notARecipe",
  [PRIVATE_ADDRESS_REASON]: "recipes.toasts.privateAddress",
};

function readToastMessage(payload: unknown): string | undefined {
  if (!payload || typeof payload !== "object") return undefined;
  const candidate = payload as Record<string, unknown>;

  if (typeof candidate.message === "string") return candidate.message;
  if (typeof candidate.description === "string") return candidate.description;

  return undefined;
}

/** Put new recipes at the top of a cached list, each once. */
function prependRecipes(recipes: RecipeDashboardDTO[]) {
  return (prev: InfiniteRecipeData | undefined): InfiniteRecipeData | undefined => {
    if (!prev?.pages?.length) {
      return {
        pages: [{ recipes, total: recipes.length, nextCursor: null }],
        pageParams: [0],
      };
    }

    const firstPage = prev.pages[0];

    if (!firstPage) return prev;

    const existingIds = new Set(firstPage.recipes.map((r) => r.id));
    const newRecipes = recipes.filter((r) => !existingIds.has(r.id));

    if (newRecipes.length === 0) return prev;

    return {
      ...prev,
      pages: [
        {
          ...firstPage,
          recipes: [...newRecipes, ...firstPage.recipes],
          total: firstPage.total + newRecipes.length,
        },
        ...prev.pages.slice(1),
      ],
    };
  };
}

/** The permissions held now, as an event is judged by them: a share's or household's end counts. */
const heldAccess = (queryClient: QueryClient, trpc: ReturnType<typeof useTRPC>) =>
  normalizePermissionsData(queryClient.getQueryData(trpc.permissions.get.queryKey()));

/**
 * Puts recipes that came into being at the top of every list whose filters hold them and whose
 * reader may view them now: a page's From and a picker's use are judged, other filters are reread,
 * and while the permissions are not read every list is. One the reader may not view is dropped.
 */
function addToLists(
  queryClient: QueryClient,
  trpc: ReturnType<typeof useTRPC>,
  recipes: RecipeDashboardDTO[]
) {
  const access = heldAccess(queryClient, trpc);
  const lists = [trpc.recipes.list.pathKey(), trpc.library.list.pathKey()];

  if (access.householdId === null) return rereadInWindow(queryClient, lists);
  const viewable = recipes.filter((recipe) => selectAllows(access, "view", recipe.householdId));
  const rereads: QueryKey[] = [];
  const inputOf = (key: QueryKey) =>
    (key[1] as { input?: Record<string, unknown> } | undefined)?.input;

  for (const [key] of queryClient.getQueriesData({ queryKey: trpc.recipes.list.pathKey() })) {
    const rows = inputOf(key)?.usable
      ? viewable.filter((recipe) => selectAllows(access, "use", recipe.householdId))
      : viewable;

    if (rows.length > 0) queryClient.setQueryData<InfiniteRecipeData>(key, prependRecipes(rows));
  }
  for (const [key] of queryClient.getQueriesData({ queryKey: trpc.library.list.pathKey() })) {
    const input = inputOf(key) as Partial<LibraryListInput> | undefined;
    const rows = viewable.filter(
      (recipe) => !input?.from?.length || input.from.includes(recipe.householdId)
    );

    if (rows.length === 0 || !libraryQueryHolds(key, "recipe")) continue;
    if (isSearchRead(key) || libraryInputNarrows(input)) rereads.push(key);
    else
      queryClient.setQueryData<InfiniteLibraryData>(key, (previous) =>
        applyRecipeUpdateToLibrary(previous, prependRecipes(rows))
      );
  }
  rereadInWindow(queryClient, rereads);
}

/** The reads both hooks' events patch or invalidate: every recipe list, detail and pending card. */
function recipeListKeys(trpc: ReturnType<typeof useTRPC>) {
  return [
    trpc.recipes.list.pathKey(),
    trpc.recipes.get.pathKey(),
    trpc.recipes.getPending.queryKey(),
    // The Library's list and Search's Categories and Tags built from it.
    trpc.library.pathKey(),
    trpc.cookbooks.recipes.pathKey(),
  ];
}

/** The enrichments that write what Search's Discover shows: a recipe's Tags, Categories or photo. */
const DISCOVER_ENRICHMENTS: ReadonlySet<RecipeEnrichmentKind> = new Set([
  "auto-tagging",
  "allergy-detection",
  "auto-categorization",
  "image-generation",
]);

/** Rereads Search's Categories and Tags, built from the recipes rather than patched, once per window. */
function rereadDiscover(
  queryClient: ReturnType<typeof useQueryClient>,
  trpc: ReturnType<typeof useTRPC>
) {
  rereadInWindow(queryClient, [trpc.library.discover.pathKey()]);
}

/**
 * The outcomes of imports and deletes, which the reader starts on any page, with their toasts:
 * mounted once in the shell. An import takes its pending card and ends in a recipe or a failure.
 */
export function useRecipeOutcomesSubscription() {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const { toast, navigation } = usePlatform();
  const { invalidate, replaceOldestOptimisticPendingRecipe, removePendingRecipe } =
    useRecipesCacheHelpers();

  // An import that ended before an outcome's subscription was live reaches neither the
  // subscription nor the pending list, so the pending list is reread with the lists.
  const live = { liveQueryKeys: recipeListKeys(trpc) };

  useRealtimeSubscription<Payload<"importStarted">>(trpc.recipes.onImportStarted, {
    ...live,
    onEvent: ({ recipeId, url }) => {
      replaceOldestOptimisticPendingRecipe(recipeId, url);
    },
  });

  useRealtimeSubscription<Payload<"imported">>(trpc.recipes.onImported, {
    ...live,
    onEvent: (payload) => {
      const pendingId = payload.pendingRecipeId ?? payload.recipe.id;
      // Read at the event; only the reader's own household's import is its placeholder and toast.
      const own = heldAccess(queryClient, trpc).householdId === payload.recipe.householdId;

      if (own) {
        replaceOldestOptimisticPendingRecipe(pendingId);
        removePendingRecipe(pendingId);
      }
      addToLists(queryClient, trpc, [payload.recipe]);
      rereadDiscover(queryClient, trpc);
      if (!own) return;
      toast.show({
        severity: payload.incomplete ? "warning" : "success",
        title: toast.translate("recipes.toasts.imported"),
        description: payload.incomplete ? toast.translate("recipes.toasts.incomplete") : undefined,
        subject: payload.recipe.name,
        actionLabel: toast.translate("recipes.toasts.view"),
        onActionPress: () => navigation.toRecipe(payload.recipe.id),
      });
    },
  });

  useRealtimeSubscription<Payload<"failed">>(trpc.recipes.onFailed, {
    ...live,
    onEvent: (payload) => {
      if (payload.recipeId) {
        replaceOldestOptimisticPendingRecipe(payload.recipeId);
        removePendingRecipe(payload.recipeId);
      }

      invalidate();
      const reasonKey = payload.reason ? TRANSLATED_REASONS[payload.reason] : undefined;

      toast.show({
        severity: "danger",
        title: toast.translate("common.import.paste.failed"),
        // Server reasons stay in the job monitor; the ones a person can act on are translated.
        description: reasonKey
          ? toast.translate(reasonKey)
          : (readToastMessage(payload) ?? toast.translate("recipes.toasts.failedDescription")),
      });
    },
  });

  useRealtimeSubscription<Payload<"deleteKept">>(trpc.recipes.onDeleteKept, {
    ...live,
    // The kept recipes left the lists tentatively; refetching brings them back.
    onEvent: (payload) => {
      invalidate();
      for (const id of payload.ids) {
        void queryClient.invalidateQueries({ queryKey: trpc.recipes.get.queryKey({ id }) });
      }
      toast.show({
        severity: "warning",
        title: toast.translate("recipes.toasts.deleteKept", { count: payload.ids.length }),
      });
    },
  });
}

/** The Library's list events: recipes created, edited, converted and deleted anywhere. */
export function useRecipeListSubscription() {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const { setAllRecipesData, removePendingRecipe } = useRecipesCacheHelpers();
  const dropFromSelection = useRecipeSelection((state) => state.drop);

  const listKeys = [trpc.config.categories.queryKey(), trpc.config.tags.queryKey()];
  const live = { liveQueryKeys: [...recipeListKeys(trpc), ...listKeys] };
  // The server saves after the mutation answers, so what is built from the recipes is reread
  // when the save is announced, not when the mutation succeeds; a save may add list entries.
  const rereadFacets = () => {
    for (const queryKey of listKeys) void queryClient.invalidateQueries({ queryKey });
    rereadDiscover(queryClient, trpc);
  };

  const updateRecipeInList = (updatedRecipe: FullRecipeDTO) => {
    setAllRecipesData((prev: InfiniteRecipeData | undefined): InfiniteRecipeData | undefined => {
      if (!prev?.pages) return prev;

      return {
        ...prev,
        pages: prev.pages.map((page) => ({
          ...page,
          recipes: page.recipes.map((r) =>
            r.id === updatedRecipe.id && !olderThanHeld(updatedRecipe.version, r.version)
              ? patchDashboardRecipeFromFull(r, updatedRecipe)
              : r
          ),
        })),
      };
    });
  };

  useRealtimeSubscription<Payload<"created">>(trpc.recipes.onCreated, {
    ...live,
    onEvent: ({ recipe }) => {
      removePendingRecipe(recipe.id);
      addToLists(queryClient, trpc, [recipe]);
      rereadFacets();
    },
  });

  useRealtimeSubscription<Payload<"updated">>(trpc.recipes.onUpdated, {
    ...live,
    onEvent: ({ recipe, source, kind }) => {
      const access = heldAccess(queryClient, trpc);

      // Heard after its share ended: the recipe is out of view, so nothing takes it back.
      if (access.householdId !== null && !selectAllows(access, "view", recipe.householdId)) return;
      updateRecipeInList(recipe);
      queryClient.setQueryData<FullRecipeDTO | null>(
        trpc.recipes.get.queryKey({ id: recipe.id }),
        (cached) => (olderThanHeld(recipe.version, cached?.version) ? cached : recipe)
      );

      // An enrichment adds no household Category; some change what Discover lists.
      if (source !== "enrichment") rereadFacets();
      else if (kind && DISCOVER_ENRICHMENTS.has(kind)) rereadDiscover(queryClient, trpc);
    },
  });

  useRealtimeSubscription<Payload<"deleted">>(trpc.recipes.onDeleted, {
    ...live,
    onEvent: ({ ids }) => {
      setAllRecipesData((prev) => removeRecipesFromLists(prev, new Set(ids)));
      dropFromSelection(ids);
      rereadFacets();

      for (const id of ids) {
        void queryClient.invalidateQueries({ queryKey: trpc.recipes.get.queryKey({ id }) });
      }
    },
  });

  useRealtimeSubscription<Payload<"converted">>(trpc.recipes.onConverted, {
    ...live,
    onEvent: (payload) => {
      updateRecipeInList(payload.recipe);
      void queryClient.invalidateQueries({
        queryKey: trpc.recipes.get.queryKey({ id: payload.recipe.id }),
      });
    },
  });

  useRealtimeSubscription<Payload<"recipeBatchCreated">>(trpc.recipes.onRecipeBatchCreated, {
    ...live,
    onEvent: ({ recipes }) => {
      addToLists(queryClient, trpc, recipes);
      rereadDiscover(queryClient, trpc);
    },
  });
}
