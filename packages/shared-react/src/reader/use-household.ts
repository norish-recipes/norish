"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";

import type {
  HouseholdAdminSettingsDto,
  HouseholdSettingsDto,
} from "@norish/shared/contracts/dto/household";

import { useTRPC } from "../trpc";

export type HouseholdData = {
  household: HouseholdSettingsDto | HouseholdAdminSettingsDto | null;
  currentUserId: string;
  /** Sign-in claims name the households, so nobody renames one. */
  claimsNameHouseholds: boolean;
};

type HouseholdResult = {
  household: HouseholdSettingsDto | HouseholdAdminSettingsDto | null;
  currentUserId: string | undefined;
  /** Whether the Reader administers their household. */
  isAdmin: boolean;
  /** Whether the Reader may rename their household: its admin, off a claim instance. */
  canRename: boolean;
  error: unknown;
  isLoading: boolean;
};

type HouseholdUpdater = (prev: HouseholdData | undefined) => HouseholdData | undefined;

type HouseholdCacheHelpers = {
  setHouseholdData: (updater: HouseholdUpdater) => void;
  invalidate: () => void;
  invalidateUserSettings: () => void;
  invalidateRecipes: () => void;
};

/** The Reader's household; null only while it loads. */
export function useHousehold(): HouseholdResult {
  const trpc = useTRPC();
  const { data, error, isLoading } = useQuery(trpc.households.get.queryOptions());
  const household = data?.household ?? null;
  const isAdmin = household?.users.some((u) => u.id === data?.currentUserId && u.isAdmin) ?? false;

  return {
    household,
    currentUserId: data?.currentUserId,
    isAdmin,
    canRename: isAdmin && data?.claimsNameHouseholds === false,
    error,
    isLoading,
  };
}

/** A rename draft: the name it stores, and whether Save may send it while the Reader may rename. */
export function useHouseholdRenameDraft(draft: string): { trimmed: string; canSave: boolean } {
  const { household, canRename } = useHousehold();
  const trimmed = draft.trim();

  return {
    trimmed,
    canSave: canRename && household !== null && trimmed.length > 0 && trimmed !== household.name,
  };
}

/** Writes to the cached household and what depends on it, without reading it. */
export function useHouseholdCacheHelpers(): HouseholdCacheHelpers {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const queryKey = trpc.households.get.queryKey();

  return {
    setHouseholdData: (updater) => {
      queryClient.setQueryData<HouseholdData>(queryKey, updater);
    },
    invalidate: () => {
      void queryClient.invalidateQueries({ queryKey });
    },
    invalidateUserSettings: () => {
      void queryClient.invalidateQueries({ queryKey: trpc.user.get.queryKey() });
    },
    // Every recipe page: only it draws the author's profile.
    invalidateRecipes: () => {
      void queryClient.invalidateQueries({ queryKey: trpc.recipes.get.pathKey() });
    },
  };
}
