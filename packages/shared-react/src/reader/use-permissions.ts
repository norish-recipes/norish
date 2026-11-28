"use client";

import type { QueryClient, QueryKey } from "@tanstack/react-query";
import { useEffect } from "react";
import { partialMatchKey, useQuery, useQueryClient } from "@tanstack/react-query";

import type { PayloadOf } from "@norish/shared/contracts/realtime/catalogue";
import type { PermissionsRealtime } from "@norish/shared/contracts/realtime/permissions";

import type { ReaderPermissions, SharingHousehold } from "./permission-selectors";
import { useRealtimeSubscription } from "../realtime";
import { useTRPC } from "../trpc";
import { normalizePermissionsData, selectAllows, selectSharedFrom } from "./permission-selectors";
import { useHousehold } from "./use-household";
import { useReader } from "./use-reader";

const DEFAULTS = normalizePermissionsData(undefined);

/**
 * One slice of what the Reader may do, so a reader of one permission doesn't render for another.
 * The conservative defaults answer until the server has.
 */
export function usePermissions<T>(select: (permissions: ReaderPermissions) => T): T {
  const trpc = useTRPC();
  const { data } = useQuery({
    ...trpc.permissions.get.queryOptions(),
    select: (permissions) => select(normalizePermissionsData(permissions)),
  });

  return data === undefined ? select(DEFAULTS) : data;
}

/** The Reader as the Owner of what they make, for an optimistic row; null until both are known. */
export function useReaderOwner(): { userId: string; householdId: string } | null {
  const userId = useReader().user?.id;
  const householdId = usePermissions((permissions) => permissions.householdId);

  return userId && householdId ? { userId, householdId } : null;
}

type RecipePermissions = {
  /** Until the server has answered, every check below says no. */
  isLoading: boolean;
  canViewRecipe: (householdId: string) => boolean;
  canEditRecipe: (householdId: string) => boolean;
  canDeleteRecipe: (householdId: string) => boolean;
  /** The household a recipe or cookbook of `householdId` is shared from; null when it is the
   * Reader's to use. */
  sharedFrom: (householdId: string) => SharingHousehold | null;
};

/** Whether the Reader may view, edit or delete a recipe or cookbook of `householdId`. */
export function useRecipePermissions(): RecipePermissions {
  const trpc = useTRPC();
  const { data: access, isLoading } = useQuery({
    ...trpc.permissions.get.queryOptions(),
    select: (permissions) => {
      const { recipePolicy, householdId, recipeSharers } = normalizePermissionsData(permissions);

      return { recipePolicy, householdId, recipeSharers };
    },
  });

  return {
    isLoading,
    canViewRecipe: (householdId) => !!access && selectAllows(access, "view", householdId),
    canEditRecipe: (householdId) => !!access && selectAllows(access, "edit", householdId),
    canDeleteRecipe: (householdId) => !!access && selectAllows(access, "delete", householdId),
    sharedFrom: (householdId) => (access ? selectSharedFrom(access, householdId) : null),
  };
}

/** The Library's From filter: the Reader's household, then each sharing its recipes with it now,
 * by name; none while nothing is shared with it. */
export function useFromChoices(): Array<{ id: string; name: string }> {
  const { household } = useHousehold();
  const { householdId, recipeSharers } = usePermissions((permissions) => permissions);

  if (!householdId || recipeSharers.length === 0) return [];

  return [{ id: householdId, name: household?.name ?? "" }, ...recipeSharers];
}

/** Every read the Permission Policy or the household's members decide: recipes, cookbooks and
 * what refers to them (Library, favourites, ratings, plan, groceries, Tags), and the policy. */
export function readerScopedKeys(trpc: ReturnType<typeof useTRPC>): QueryKey[] {
  return [
    trpc.permissions.get.queryKey(),
    trpc.recipes.pathKey(),
    trpc.cookbooks.pathKey(),
    trpc.library.pathKey(),
    trpc.favorites.pathKey(),
    trpc.ratings.pathKey(),
    trpc.calendar.pathKey(),
    trpc.groceries.pathKey(),
    trpc.config.tags.queryKey(),
  ];
}

/** Rereads what the Reader's Household Shares decide, once one changed or ran out: a recipe or
 * cookbook held of a household no longer in view goes, its Offline copy too, unless a page shows
 * it, which rereads and so draws it gone. */
export async function rereadShares(queryClient: QueryClient, trpc: ReturnType<typeof useTRPC>) {
  const fresh = await queryClient
    .query({ ...trpc.permissions.get.queryOptions(), staleTime: 0 })
    .catch(() => null);

  if (fresh) {
    const access = normalizePermissionsData(fresh);

    queryClient.removeQueries({
      predicate: (query) => {
        const householdId = (query.state.data as { householdId?: unknown } | undefined)
          ?.householdId;

        return (
          query.getObserversCount() === 0 &&
          [trpc.recipes.get.pathKey(), trpc.cookbooks.get.pathKey()].some((key) =>
            partialMatchKey(query.queryKey, key)
          ) &&
          typeof householdId === "string" &&
          !selectAllows(access, "view", householdId)
        );
      },
    });
  }
  for (const key of readerScopedKeys(trpc)) void queryClient.invalidateQueries({ queryKey: key });
}

/** The next moment a share the Reader views recipes through runs out; null when none does. */
const nextShareExpiry = (permissions: ReaderPermissions) =>
  permissions.recipeSharers.reduce<number | null>((soonest, sharer) => {
    const at = sharer.expiresAt?.getTime() ?? null;

    return at !== null && (soonest === null || at < soonest) ? at : soonest;
  }, null);

// setTimeout's longest delay; a later expiry is looked at again then.
const MAX_TIMER_MS = 2 ** 31 - 1;

/** Rereads what a policy change can alter, and what a share running out takes away; the shell
 * mounts it once. */
export function usePermissionsSubscription() {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const affectedKeys = readerScopedKeys(trpc);
  const { data: expiry, dataUpdatedAt } = useQuery({
    ...trpc.permissions.get.queryOptions(),
    select: (permissions) => nextShareExpiry(normalizePermissionsData(permissions)),
  });

  // The server stops showing an expired share's recipes at once; the clock tells the client.
  useEffect(() => {
    if (expiry === null || expiry === undefined) return;
    const timer = setTimeout(
      () => void rereadShares(queryClient, trpc),
      Math.min(Math.max(expiry - Date.now(), 0) + 1000, MAX_TIMER_MS)
    );

    return () => clearTimeout(timer);
  }, [expiry, dataUpdatedAt, queryClient, trpc]);

  useRealtimeSubscription<PayloadOf<PermissionsRealtime, "policyUpdated">>(
    trpc.permissions.onPolicyUpdated,
    {
      onEvent: () => {
        for (const key of affectedKeys) void queryClient.invalidateQueries({ queryKey: key });
      },
      liveQueryKeys: affectedKeys,
    }
  );
}
