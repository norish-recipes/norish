"use client";

import type { Mutation } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { createContext, use, useEffect, useState } from "react";
import { useMutation, useMutationState, useQuery, useQueryClient } from "@tanstack/react-query";

import type {
  DeviceBlocks,
  DeviceKind,
  DevicePreferences,
  DevicePreferencesUpdate,
} from "@norish/shared/contracts/zod/device-preferences";
import {
  DEVICE_PREFERENCE_DEFAULTS,
  deviceBlocks,
} from "@norish/shared/contracts/zod/device-preferences";

import { shouldPreserveOptimisticUpdate } from "../offline/optimistic-updates";
import { usePlatform } from "../platform";
import { useTRPC } from "../trpc";
import { useDraftedPreference } from "./use-device-preferences-draft";

type Write = { kind: DeviceKind; preferences: DevicePreferencesUpdate };

function withWrite(blocks: DeviceBlocks | undefined, { kind, preferences }: Write): DeviceBlocks {
  const base = blocks ?? deviceBlocks({});

  return { ...base, [kind]: { ...base[kind], ...preferences } };
}

type Visit = readonly [Partial<DevicePreferences>, (write: DevicePreferencesUpdate) => void];

const ForVisitContext = createContext<Visit | null>(null);

/**
 * Below it a reader sees their own cached choices, or the defaults, and a change lasts for the visit,
 * held here and never in the cache or on the server: a shared recipe, whoever reads it.
 */
export function DevicePreferencesForVisit({ children }: { children: ReactNode }) {
  const [changes, setChanges] = useState<Partial<DevicePreferences>>({});
  const write = (next: DevicePreferencesUpdate) => setChanges((prev) => ({ ...prev, ...next }));

  return <ForVisitContext value={[changes, write]}>{children}</ForVisitContext>;
}

/** The Device Kind the reader's choices apply to: a platform fact, from the adapter. */
export function useDeviceKind(): DeviceKind {
  return usePlatform().deviceKind;
}

type SetDevicePreference<V> = (next: V | ((prev: V) => V)) => void;

type DevicePreferenceState<V> = readonly [V, SetDevicePreference<V>];

/**
 * One Device Preference for the platform's Device Kind and its setter, like `useState`. An Arrange
 * draft stands over the read; the setter writes what is stored.
 */
export function useDevicePreference<K extends keyof DevicePreferences>(
  key: K
): DevicePreferenceState<DevicePreferences[K]> {
  const [stored, setStored] = useStoredDevicePreference(key);
  const drafted = useDraftedPreference(key);

  return [drafted ?? stored, setStored];
}

/** Whether the reader's stored Device Preferences have loaded; until then a read is the defaults. */
export function useDevicePreferencesLoaded(): boolean {
  const trpc = useTRPC();
  const visit = use(ForVisitContext);
  const { data } = useQuery({
    ...trpc.user.getDevicePreferences.queryOptions(),
    select: () => true,
    enabled: !visit,
    refetchOnMount: false,
  });

  return data === true;
}

/**
 * Writes Device Preferences for one Device Kind: one at a time, and through the Outbox while Offline.
 * The cache takes a write once stored or queued; until then the reader draws it over the cache.
 */
export function useDevicePreferencesWrite() {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const mutationKey = trpc.user.setDevicePreferences.mutationKey();
  const queryKey = trpc.user.getDevicePreferences.queryKey();
  const store = (write: Write) =>
    queryClient.setQueryData(queryKey, (blocks) => withWrite(blocks, write));

  return useMutation({
    ...trpc.user.setDevicePreferences.mutationOptions({
      onMutate: () => {
        const held = queryClient.getQueryData(queryKey);

        // Set by hand first: a cancelled read reverts to that, which a copy restored from the
        // Offline Cache mid-read is not. The cancel keeps a read from before the write off it.
        if (!held) return;
        queryClient.setQueryData(queryKey, held);
        void queryClient.cancelQueries({ queryKey });
      },
      onSuccess: (_result, write) => store(write),
      onError: (error, write) => {
        if (shouldPreserveOptimisticUpdate(error)) store(write);
      },
      onSettled: (_result, error) => {
        // Queued in the Outbox: nothing to read. Otherwise read again once the last write settles.
        if (error && shouldPreserveOptimisticUpdate(error)) return;
        if (queryClient.isMutating({ mutationKey }) === 1) {
          void queryClient.invalidateQueries({ queryKey });
        }
      },
    }),
    // One at a time, so two quick changes land in the order they were made.
    scope: { id: "device-preferences" },
  });
}

/**
 * The stored Device Preference for the platform's Device Kind and its setter, like `useState`. The
 * read selects that one choice; a change is optimistic and written through the Outbox while Offline.
 */
export function useStoredDevicePreference<K extends keyof DevicePreferences>(
  key: K
): DevicePreferenceState<DevicePreferences[K]> {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const kind = useDeviceKind();
  const visit = use(ForVisitContext);
  const mutationKey = trpc.user.setDevicePreferences.mutationKey();

  const { data: stored = DEVICE_PREFERENCE_DEFAULTS[key] } = useQuery({
    ...trpc.user.getDevicePreferences.queryOptions(),
    select: (blocks) => blocks[kind][key],
    enabled: !visit,
    // Leaf components read it on every row: the seed, the Warm Set and the writes keep it current.
    refetchOnMount: false,
  });

  // A copy saved before this page loaded is read again: it can beat the seed when this device's
  // clock runs fast. Offline that read fails and the copy stays.
  useEffect(() => {
    const devicePreferences = trpc.user.getDevicePreferences.queryKey();
    const savedAt = queryClient.getQueryState(devicePreferences)?.dataUpdatedAt ?? 0;

    if (!visit && savedAt > 0 && savedAt < performance.timeOrigin) {
      void queryClient.refetchQueries(
        { queryKey: devicePreferences, exact: true },
        { cancelRefetch: false }
      );
    }
  }, [queryClient, trpc, stored, visit]);
  // A write still on its way is drawn over the cache, and over any read that lands before it.
  const unsettled = useMutationState({
    filters: {
      mutationKey,
      status: "pending",
      predicate: (mutation) => {
        const write = mutation.state.variables as Write | undefined;

        return write?.kind === kind && write.preferences[key] !== undefined;
      },
    },
    select: (mutation: Mutation<unknown, unknown, Write>) =>
      mutation.state.variables?.preferences[key] as DevicePreferences[K],
  });
  const value = visit ? (visit[0][key] ?? stored) : (unsettled.at(-1) ?? stored);

  const { mutate } = useDevicePreferencesWrite();

  const setValue: SetDevicePreference<DevicePreferences[K]> = (next) => {
    // typeof cannot narrow an unconstrained value-or-updater union.
    const resolved =
      typeof next === "function"
        ? (next as (prev: DevicePreferences[K]) => DevicePreferences[K])(value)
        : next;
    const write: Write = { kind, preferences: { [key]: resolved } };

    if (visit) visit[1](write.preferences);
    else mutate(write);
  };

  return [value, setValue] as const;
}
