"use client";

import { useSyncExternalStore } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import type {
  CreateHouseholdShareInputDto,
  HouseholdShareDto,
  HouseholdShareInviteDto,
} from "@norish/shared/contracts/dto/household-shares";
import type { HouseholdShareStatus, ShareInviteRefusal } from "@norish/shared/lib/household-shares";
import { shareLinkExpiryPolicies } from "@norish/shared/contracts/zod/share-links";
import { householdShareStatus, shareInviteRefusalOf } from "@norish/shared/lib/household-shares";

import { answered, wentThrough } from "../offline/settled";
import { usePlatform } from "../platform";
import { useTRPC } from "../trpc";
import { SECRET_ANSWER } from "../trpc/one-time-secret";
import { usePermissions } from "./use-permissions";

export type ShareExpiryPolicy = CreateHouseholdShareInputDto["expiresIn"];

/** The expiry choices, shortest first, as Share Links offer them. */
export const SHARE_EXPIRY_POLICIES = shareLinkExpiryPolicies;

/** A message and its values, for whichever app renders it; a date is its timestamp. */
export type ShareMessage = { key: string; values?: Record<string, number | string> };

const SHARES = "settings.household.shares";

/** A row's facts: what the share opens, then how long it runs. */
export function householdShareFacts(share: HouseholdShareView): ShareMessage[] {
  const what = [
    ...(share.recipes ? [{ key: `${SHARES}.what.recipes` }] : []),
    ...(share.mealPlan ? [{ key: `${SHARES}.what.mealPlan` }] : []),
  ];

  if (share.status === "invited")
    return [...what, { key: `${SHARES}.durations.${share.expiryPolicy}` }];
  if (share.status !== "live") return what;

  return [
    ...what,
    share.expiresAt
      ? { key: `${SHARES}.until`, values: { date: share.expiresAt.getTime() } }
      : { key: `${SHARES}.durations.forever` },
  ];
}

/** A row's tag: an invite's hours left, or that the share expired; none while it runs. */
export function householdShareTag(share: HouseholdShareView, now: number): ShareMessage | null {
  if (share.status === "expired") return { key: `${SHARES}.expired` };
  if (share.status !== "invited") return null;

  const hours = Math.max(1, Math.ceil((share.inviteExpiresAt.getTime() - now) / 3_600_000));

  return { key: `${SHARES}.hoursLeft`, values: { hours } };
}

/** A share as a list shows it, with where it stands now. */
export type HouseholdShareView = HouseholdShareDto & { status: HouseholdShareStatus };

export const SHARE_INVITE_REFUSAL_COPY: Record<ShareInviteRefusal, string> = {
  gone: "common.household.shares.refused.gone",
  used: "common.household.shares.refused.used",
  expired: "common.household.shares.refused.expired",
  own: "common.household.shares.refused.own",
  already: "common.household.shares.refused.already",
  "not-admin": "common.household.shares.refused.notAdmin",
};

// Statuses turn with the clock; a minute is as fine as any list shows them.
const minuteNow = () => Math.floor(Date.now() / 60_000) * 60_000;
const everyMinute = (onTick: () => void) => {
  const interval = setInterval(onTick, 60_000);

  return () => clearInterval(interval);
};

/** The clock household shares are judged by, to the minute. */
export function useShareClock(): number {
  return useSyncExternalStore(everyMinute, minuteNow, minuteNow);
}

/** The household's shares: those it gives and those it receives, each with its status now. */
export function useHouseholdShares() {
  const trpc = useTRPC();
  const now = useShareClock();
  const { data, error, isLoading } = useQuery(trpc.householdShares.list.queryOptions());
  const withStatus = (share: HouseholdShareDto): HouseholdShareView => ({
    ...share,
    status: householdShareStatus(share, now),
  });

  return {
    given: (data?.given ?? []).map(withStatus).filter((share) => share.status !== "inviteExpired"),
    received: (data?.received ?? []).map(withStatus),
    isRead: data !== undefined,
    isLoading,
    error,
    now,
  };
}

/** Whether a new share may open recipes: not under the Everyone policy, where all see them. */
export function useCanShareRecipes(): boolean {
  return usePermissions((permissions) => permissions.recipePolicy.view !== "everyone");
}

/** What an invite link's page shows the signed-in reader. */
export function useShareInviteQuery(token: string) {
  const trpc = useTRPC();

  return useQuery({ ...trpc.householdShares.invite.queryOptions({ token }), retry: false });
}

type ShareRef = Pick<HouseholdShareDto, "id" | "version">;
type SharedWhat = Pick<HouseholdShareDto, "recipes" | "mealPlan">;

/** The admin's writes on the household's shares; each resolves whether it went through. */
export function useHouseholdShareMutations() {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const { toast } = usePlatform();
  const reread = () =>
    void queryClient.invalidateQueries({ queryKey: trpc.householdShares.list.queryKey() });
  // A refusal says only that the action did not happen.
  const failed = (copy: string) => () => {
    reread();
    toast.show({ severity: "danger", title: toast.translate(copy) });
  };
  const options = (copy: string) => ({ onSuccess: reread, onError: failed(copy) });

  const create = useMutation(
    trpc.householdShares.create.mutationOptions({
      ...SECRET_ANSWER,
      ...options("common.household.shares.failed.create"),
    })
  );
  const renew = useMutation(
    trpc.householdShares.renewInvite.mutationOptions({
      ...SECRET_ANSWER,
      ...options("common.household.shares.failed.invite"),
    })
  );
  const change = useMutation(
    trpc.householdShares.change.mutationOptions(options("common.household.shares.failed.change"))
  );
  const extend = useMutation(
    trpc.householdShares.extend.mutationOptions(options("common.household.shares.failed.extend"))
  );
  const end = useMutation(
    trpc.householdShares.end.mutationOptions(options("common.household.shares.failed.end"))
  );
  const accept = useMutation(
    trpc.householdShares.accept.mutationOptions({
      onSuccess: () => {
        reread();
        toast.show({
          severity: "success",
          title: toast.translate("common.household.shares.accepted"),
        });
      },
      onError: (error) => {
        const refusal = shareInviteRefusalOf(error.message);

        failed(
          refusal ? SHARE_INVITE_REFUSAL_COPY[refusal] : "common.household.shares.failed.accept"
        )();
        void queryClient.invalidateQueries({ queryKey: trpc.householdShares.invite.pathKey() });
      },
    })
  );

  return {
    createShare: (input: CreateHouseholdShareInputDto): Promise<HouseholdShareInviteDto | null> =>
      answered(create.mutateAsync(input)),
    renewInvite: (share: ShareRef): Promise<HouseholdShareInviteDto | null> =>
      answered(renew.mutateAsync({ id: share.id, version: share.version })),
    changeShare: (share: ShareRef, what: SharedWhat) =>
      wentThrough(change.mutateAsync({ id: share.id, version: share.version, ...what })),
    /** Runs an expired share again from now, opening `what`. */
    extendShare: (share: ShareRef, expiresIn: ShareExpiryPolicy, what: SharedWhat) =>
      wentThrough(extend.mutateAsync({ id: share.id, version: share.version, expiresIn, ...what })),
    endShare: (share: ShareRef) =>
      wentThrough(end.mutateAsync({ id: share.id, version: share.version })),
    acceptInvite: (token: string) => wentThrough(accept.mutateAsync({ token })),
    /** Drops a new invite's answer, once its link is no longer shown. */
    forgetInvite: () => {
      create.reset();
      renew.reset();
    },
    pending: {
      create: create.isPending,
      renew: renew.isPending,
      change: change.isPending,
      extend: extend.isPending,
      end: end.isPending,
      accept: accept.isPending,
    },
  };
}
