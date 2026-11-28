"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";

import type { HouseholdAdminSettingsDto } from "@norish/shared/contracts/dto/household";
import type { EventName, PayloadOf } from "@norish/shared/contracts/realtime/catalogue";
import type { HouseholdsRealtime } from "@norish/shared/contracts/realtime/households";

import type { HouseholdData } from "./use-household";
import { usePlatform } from "../platform";
import { useRealtimeSubscription } from "../realtime";
import { useTRPC } from "../trpc";
import { useHouseholdCacheHelpers } from "./use-household";
import { readerScopedKeys, rereadSharedView, rereadShares } from "./use-permissions";
import { useReader } from "./use-reader";

type Payload<E extends EventName<HouseholdsRealtime>> = PayloadOf<HouseholdsRealtime, E>;

/** Keeps the cached household current; the shell mounts it once. */
export function useHouseholdSubscription() {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const currentUserId = useReader().user?.id;
  const { setHouseholdData, invalidate, invalidateUserSettings, invalidateRecipes } =
    useHouseholdCacheHelpers();
  const { toast, showError } = usePlatform();

  // What these events patch or invalidate: the household, the reader's settings, and the recipe
  // pages, the one place an author is drawn.
  const live = {
    liveQueryKeys: [
      trpc.households.get.queryKey(),
      trpc.user.get.queryKey(),
      trpc.recipes.get.pathKey(),
    ],
  };

  // Every household write names this read's household; a screen that shows none still needs it.
  useQuery(trpc.households.get.queryOptions());

  // onCreated user-scoped: the reader's household after joining, leaving or being removed
  useRealtimeSubscription<Payload<"created">>(trpc.households.onCreated, {
    ...live,
    onEvent: (payload) => {
      setHouseholdData((prev) => ({
        household: payload.household,
        currentUserId: prev?.currentUserId ?? currentUserId ?? "",
        // The event can beat the first read; until that read says otherwise, offer no rename.
        claimsNameHouseholds: prev?.claimsNameHouseholds ?? true,
      }));
      // Another household: nearly every read answers for the household, so all go again.
      void queryClient.invalidateQueries();
    },
  });

  // onKicked user-scoped: when current user is kicked
  useRealtimeSubscription<Payload<"userKicked">>(trpc.households.onKicked, {
    ...live,
    onEvent: () => {
      toast.show({
        severity: "warning",
        title: toast.translate("common.household.removedTitle"),
        description: toast.translate("common.household.removedDescription"),
      });

      // Their new household of one arrived through onCreated just before.
    },
  });

  // onFailed user-scoped: error notifications
  useRealtimeSubscription<Payload<"failed">>(trpc.households.onFailed, {
    ...live,
    onEvent: (payload) => {
      showError(payload.reason, "household-subscription:onFailed");
      invalidate();
    },
  });

  // onUserJoined household-scoped: when another user joins
  useRealtimeSubscription<Payload<"userJoined">>(trpc.households.onUserJoined, {
    ...live,
    onEvent: (payload) => {
      rereadReaderScope();
      setHouseholdData((prev) => {
        if (!prev?.household) return prev;

        // Check if user already exists (shouldn't happen, but be safe)
        const userExists = prev.household.users.some((u) => u.id === payload.user.id);

        if (userExists) return prev;

        return {
          ...prev,
          household: {
            ...prev.household,
            // A join uses up the code, so the admin's card stops showing it.
            ...("joinCode" in prev.household && { joinCode: null, joinCodeExpiresAt: null }),
            users: [
              ...prev.household.users,
              {
                id: payload.user.id,
                name: payload.user.name,
                isAdmin: payload.user.isAdmin,
                version: payload.user.version,
              },
            ],
          },
        };
      });
    },
  });

  // A member's recipes and cookbooks come and go with them; a joiner's household of one brings its
  // lists, catalogue, Stores and Pantry too.
  const rereadReaderScope = () => {
    for (const key of [
      ...readerScopedKeys(trpc),
      trpc.lists.pathKey(),
      trpc.ingredients.pathKey(),
      trpc.stores.pathKey(),
      trpc.pantry.pathKey(),
    ]) {
      void queryClient.invalidateQueries({ queryKey: key });
    }
  };

  const removeMember = (payload: { userId: string }) => {
    rereadReaderScope();
    setHouseholdData((prev) => {
      if (!prev?.household) return prev;

      return {
        ...prev,
        household: {
          ...prev.household,
          users: prev.household.users.filter((u) => u.id !== payload.userId),
        },
      };
    });
  };

  // onUserLeft user-scoped: when another user leaves
  useRealtimeSubscription<Payload<"userLeft">>(trpc.households.onUserLeft, {
    ...live,
    onEvent: removeMember,
  });

  // onMemberRemoved household-scoped: when a member is kicked (for remaining members)
  useRealtimeSubscription<Payload<"memberRemoved">>(trpc.households.onMemberRemoved, {
    ...live,
    onEvent: removeMember,
  });

  // onAdminTransferred household-scoped: when admin is transferred
  useRealtimeSubscription<Payload<"adminTransferred">>(trpc.households.onAdminTransferred, {
    ...live,
    onEvent: (payload) => {
      // The server answers the transfer before running it, so the giver hears of it here.
      if (payload.oldAdminId === currentUserId) {
        const held = queryClient.getQueryData<HouseholdData>(trpc.households.get.queryKey());

        toast.show({
          severity: "success",
          title: toast.translate("common.household.adminTransferred", {
            name:
              held?.household?.users.find((user) => user.id === payload.newAdminId)?.name ??
              toast.translate("common.household.unknownMember"),
          }),
        });
      }

      setHouseholdData((prev) => {
        if (!prev?.household) return prev;

        return {
          ...prev,
          household: {
            ...prev.household,
            version: payload.version,
            users: prev.household.users.map((u) => ({
              ...u,
              isAdmin: u.id === payload.newAdminId,
            })),
          },
        };
      });

      // A new admin refetches to get the join code.
      if (payload.newAdminId === currentUserId) invalidate();
    },
  });

  // onJoinCodeRegenerated household-scoped: when join code is regenerated
  useRealtimeSubscription<Payload<"joinCodeRegenerated">>(trpc.households.onJoinCodeRegenerated, {
    ...live,
    onEvent: (payload) => {
      setHouseholdData((prev) => {
        if (!prev?.household) return prev;

        // Only update if this is an admin view (has joinCode field)
        const adminHousehold = prev.household as HouseholdAdminSettingsDto;

        if (!("joinCode" in adminHousehold)) {
          return {
            ...prev,
            household: {
              ...prev.household,
              version: payload.version,
            },
          };
        }

        return {
          ...prev,
          household: {
            ...prev.household,
            version: payload.version,
            joinCode: payload.joinCode,
            joinCodeExpiresAt: new Date(payload.joinCodeExpiresAt),
          },
        };
      });
    },
  });

  useRealtimeSubscription<Payload<"renamed">>(trpc.households.onRenamed, {
    ...live,
    onEvent: (payload) => {
      // A late rename, or one of the household the reader left, changes nothing.
      setHouseholdData((prev) =>
        prev?.household?.id === payload.householdId && payload.version > prev.household.version
          ? {
              ...prev,
              household: { ...prev.household, name: payload.name, version: payload.version },
            }
          : prev
      );
    },
  });

  // A share given or received changed; only this household's own channel's word counts.
  useRealtimeSubscription<Payload<"shareChanged">>(trpc.households.onShareChanged, {
    liveQueryKeys: [trpc.householdShares.list.queryKey()],
    onEvent: (payload) => {
      const held = queryClient.getQueryData<HouseholdData>(trpc.households.get.queryKey());

      if (held?.household?.id !== payload.householdId) return;
      void queryClient.invalidateQueries({ queryKey: trpc.householdShares.list.queryKey() });
      // A received share's recipes come or go with it.
      void rereadShares(queryClient, trpc);
    },
  });

  // What it views through a share moved or was renamed; the word names no sharer, so all is reread.
  useRealtimeSubscription<Payload<"sharedViewChanged">>(trpc.households.onSharedViewChanged, {
    onEvent: (payload) => {
      const held = queryClient.getQueryData<HouseholdData>(trpc.households.get.queryKey());

      if (held?.household?.id === payload.householdId) void rereadSharedView(queryClient, trpc);
    },
  });

  useRealtimeSubscription<Payload<"allergiesUpdated">>(trpc.households.onAllergiesUpdated, {
    ...live,
    onEvent: (payload) => {
      setHouseholdData((prev) => {
        if (!prev?.household) return prev;

        return {
          ...prev,
          household: {
            ...prev.household,
            allergies: payload.allergies,
          },
        };
      });
    },
  });

  // onMemberProfileUpdated household-scoped: a member's avatar changed
  // (ADR-0021). No echo suppression — the actor's other tabs converge
  // through this too.
  useRealtimeSubscription<Payload<"memberProfileUpdated">>(trpc.households.onMemberProfileUpdated, {
    ...live,
    onEvent: (payload) => {
      if (payload.userId === currentUserId) {
        invalidateUserSettings();
      }

      // The recipe page draws the author's profile picture.
      invalidateRecipes();
    },
  });
}
