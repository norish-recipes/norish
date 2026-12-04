"use client";

import type { QueryClient, QueryKey } from "@tanstack/react-query";
import { createContext, use, useEffect } from "react";
import { onlineManager, useQuery, useQueryClient } from "@tanstack/react-query";

import type { PayloadOf } from "@norish/shared/contracts/realtime/catalogue";
import type { PermissionsRealtime } from "@norish/shared/contracts/realtime/permissions";

import type { EntryRights, ReaderPermissions, Rights } from "./permission-selectors";
import { useRealtimeSubscription } from "../realtime";
import { useTRPC } from "../trpc";
import { forgetUnviewable } from "./forget-unviewable";
import {
  liveByClock,
  normalizePermissionsData,
  selectEntryRights,
  selectRights,
} from "./permission-selectors";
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

type HouseholdRow = { householdId: string };

/** True below a page showing what a Share Link gives: the reader holds nothing on it, so may do
 * nothing with it, whatever the policy says of its household. */
export const NoRightsContext = createContext(false);

/** The one answer to what the Reader may do with a recipe or cookbook (`of`) or a plan entry
 * (`ofEntry`), from the server's permissions: until they are read, nothing. */
export function useRights(): {
  isLoading: boolean;
  of: (row: HouseholdRow) => Rights;
  ofEntry: (entry: HouseholdRow) => EntryRights;
  /** A held row the permissions now say the Reader may not open; while they are unread, none. */
  outOfView: (row: HouseholdRow) => boolean;
} {
  const trpc = useTRPC();
  const none = use(NoRightsContext);
  const { data, isLoading } = useQuery({
    ...trpc.permissions.get.queryOptions(),
    // A Share Link's page is also read signed out, where this read is refused.
    enabled: !none,
    select: (permissions) => {
      const { recipePolicy, householdId, recipeSharers, planSharers } =
        normalizePermissionsData(permissions);

      return { recipePolicy, householdId, recipeSharers, planSharers };
    },
  });
  const access = none ? undefined : data;
  const of = (row: HouseholdRow): Rights =>
    none
      ? { ...selectRights(undefined, row.householdId), canView: true, readOnly: true }
      : selectRights(access, row.householdId);

  return {
    isLoading,
    of,
    ofEntry: (entry) => selectEntryRights(access, entry.householdId),
    outOfView: (row) => access?.householdId != null && !of(row).canView,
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
 * what refers to them (Library, favourites, ratings, plan, groceries, Tags, a Share Link's Open). */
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
    trpc.shareLinks.getShared.pathKey(),
  ];
}

/** Takes out of the cache what the permissions held now no longer show. */
const forgetByHeld = (queryClient: QueryClient, trpc: ReturnType<typeof useTRPC>) =>
  forgetUnviewable(
    queryClient,
    trpc,
    normalizePermissionsData(queryClient.getQueryData(trpc.permissions.get.queryKey()))
  );

/** Rereads what the Reader's Household Shares decide once one changed or ran out, dropping what is
 * held of a household out of view; offline, a share ends by the device clock. */
export async function rereadShares(queryClient: QueryClient, trpc: ReturnType<typeof useTRPC>) {
  // Offline, a read waits for the network rather than failing.
  const reached =
    onlineManager.isOnline() &&
    (await queryClient.query({ ...trpc.permissions.get.queryOptions(), staleTime: 0 }).then(
      () => true,
      () => false
    ));

  if (!reached) {
    queryClient.setQueryData(trpc.permissions.get.queryKey(), (held) =>
      held
        ? {
            ...held,
            recipeSharers: liveByClock(held.recipeSharers),
            planSharers: liveByClock(held.planSharers),
          }
        : held
    );
  }
  forgetByHeld(queryClient, trpc);
  for (const key of readerScopedKeys(trpc)) void queryClient.invalidateQueries({ queryKey: key });
}

/** What a household shares with the Reader's changed: no held copy of a row seen through a
 * recipe share is trusted, so each is dropped before the reread. */
export async function rereadSharedView(queryClient: QueryClient, trpc: ReturnType<typeof useTRPC>) {
  const held = normalizePermissionsData(queryClient.getQueryData(trpc.permissions.get.queryKey()));

  forgetUnviewable(queryClient, trpc, { ...held, recipeSharers: [] });
  await rereadShares(queryClient, trpc);
}

/** The next moment a share the Reader views recipes or a plan through runs out; null when none does. */
const nextShareExpiry = (permissions: ReaderPermissions) =>
  [...permissions.recipeSharers, ...permissions.planSharers].reduce<number | null>(
    (soonest, sharer) => {
      const at = sharer.expiresAt?.getTime() ?? null;

      return at !== null && (soonest === null || at < soonest) ? at : soonest;
    },
    null
  );

// setTimeout's longest delay; a later expiry is looked at again then.
const MAX_TIMER_MS = 2 ** 31 - 1;
// ponytail: a fixed retry while the device clock reads past a share the server still lists.
const CLOCK_AHEAD_RETRY_MS = 60_000;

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

  // On every permissions read, fresh or restored with the cache.
  useEffect(() => forgetByHeld(queryClient, trpc), [dataUpdatedAt, queryClient, trpc]);

  // The server stops showing an expired share's recipes at once; the clock says when to ask. Past
  // it already while the server still lists the share, the clock runs ahead: ask again later.
  useEffect(() => {
    if (expiry === null || expiry === undefined) return;
    const left = expiry - Date.now();
    const delay = left > 0 ? left + 1000 : onlineManager.isOnline() ? CLOCK_AHEAD_RETRY_MS : 0;
    const timer = setTimeout(
      () => void rereadShares(queryClient, trpc),
      Math.min(delay, MAX_TIMER_MS)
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
