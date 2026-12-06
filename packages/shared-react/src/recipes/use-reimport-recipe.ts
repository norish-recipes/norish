"use client";

import { useState } from "react";
import { useMutation } from "@tanstack/react-query";

import type { PayloadOf } from "@norish/shared/contracts/realtime/catalogue";
import type { RecipesRealtime } from "@norish/shared/contracts/realtime/recipes";

import { usePlatform } from "../platform/platform";
import { useRealtimeSubscription } from "../realtime";
import { useTRPC } from "../trpc";
import { useRecipeMutationErrorToast } from "./use-recipe-mutation-error-toast";

type Payload<E extends "updated" | "failed"> = PayloadOf<RecipesRealtime, E>;

export interface ReimportRecipeResult {
  /** Import the recipe again from its URL, writing over it once the import finishes. */
  reimport: () => void;
  /** From the request until the reimported recipe, or its failure, arrives. */
  isReimporting: boolean;
}

/**
 * Reimport: a recipe imported from a URL, imported again from it under the
 * importer's current AI configuration and Import Adjustments, in place. It is
 * queued like any import; the recipe page's own subscription writes the new
 * recipe and toasts a failure, so this only says it started and finished.
 */
export function useReimportRecipe(recipeId: string): ReimportRecipeResult {
  const trpc = useTRPC();
  const { toast } = usePlatform();
  const showErrorToast = useRecipeMutationErrorToast("recipes.reimport.failed");
  const [isWaiting, setIsWaiting] = useState(false);

  const mutation = useMutation(
    trpc.recipes.reimport.mutationOptions({
      onSuccess: () => {
        setIsWaiting(true);
        toast.show({
          severity: "default",
          title: toast.translate("recipes.reimport.started"),
          description: toast.translate("recipes.reimport.inProgress"),
        });
      },
      onError: (error) => showErrorToast(error, "reimport"),
    })
  );

  useRealtimeSubscription<Payload<"updated">>(trpc.recipes.onUpdated, {
    enabled: isWaiting,
    onEvent: ({ recipe, source }) => {
      if (recipe.id !== recipeId || source !== "reimport") return;

      setIsWaiting(false);
      toast.show({ severity: "success", title: toast.translate("recipes.reimport.done") });
    },
  });

  useRealtimeSubscription<Payload<"failed">>(trpc.recipes.onFailed, {
    enabled: isWaiting,
    onEvent: ({ recipeId: failedId }) => {
      if (failedId === recipeId) setIsWaiting(false);
    },
  });

  return {
    reimport: () => mutation.mutate({ recipeId }),
    isReimporting: mutation.isPending || isWaiting,
  };
}
