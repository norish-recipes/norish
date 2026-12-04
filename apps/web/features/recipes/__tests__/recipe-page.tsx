import type { ReactNode } from "react";
import { fakeProcedure } from "@/__tests__/helpers/trpc-fake";
import { QueryClientProvider } from "@tanstack/react-query";

import type { RecipePageState } from "@norish/shared-react/recipes";
import type { RecipeEnrichmentKind } from "@norish/shared/lib/recipe-enrichment";
import { PlatformProvider } from "@norish/shared-react/platform";
import { createTestQueryClient, fakePlatformAdapter } from "@norish/shared-react/platform/testing";
import { RecipePageProvider, useRecipePageStore } from "@norish/shared-react/recipes";

/**
 * The recipe page's real store and reads over a Query cache seeded with `recipe` and its
 * `enrichment` states; the test mocks `@norish/shared-react/trpc` with `mockTRPC`.
 * `page()` is the store as last rendered.
 */
export function onRecipePage(
  recipe: { id: string; [field: string]: unknown },
  { enrichment = {} }: { enrichment?: Partial<Record<RecipeEnrichmentKind, string>> } = {}
) {
  // Seeded reads stay as seeded; a test that wants a read on its way starts one.
  const queryClient = createTestQueryClient();

  queryClient.setQueryDefaults([], { staleTime: Infinity });
  let state: RecipePageState | undefined;

  queryClient.setQueryData(fakeProcedure("recipes.get").queryKey({ id: recipe.id }), recipe);
  queryClient.setQueryData(
    fakeProcedure("recipes.enrichmentStatus").queryKey({ recipeId: recipe.id }),
    {
      recipeId: recipe.id,
      kinds: Object.entries(enrichment).map(([kind, state]) => ({ kind, state })),
    }
  );

  function Probe() {
    state = useRecipePageStore((page) => page);

    return null;
  }

  const platform = fakePlatformAdapter();

  function wrapper({ children }: { children: ReactNode }) {
    return (
      <QueryClientProvider client={queryClient}>
        <PlatformProvider adapter={platform}>
          <RecipePageProvider recipeId={recipe.id}>
            <Probe />
            {children}
          </RecipePageProvider>
        </PlatformProvider>
      </QueryClientProvider>
    );
  }

  const page = () => {
    if (!state) throw new Error("The recipe page has not rendered");

    return state;
  };

  return { wrapper, queryClient, page };
}
