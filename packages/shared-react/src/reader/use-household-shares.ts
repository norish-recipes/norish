"use client";

import { useState, useSyncExternalStore } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import type {
  CreateHouseholdShareInputDto,
  HouseholdShareDto,
  HouseholdShareInviteDto,
  SharedWhatDto as SharedWhat,
  ShareInviteViewDto,
} from "@norish/shared/contracts/dto/household-shares";
import type { HouseholdShareStatus, ShareInviteRefusal } from "@norish/shared/lib/household-shares";
import {
  householdShareStatus,
  SHARE_SETTINGS,
  SHARE_WORDS,
} from "@norish/shared/lib/household-shares";
import { refusalOf } from "@norish/shared/lib/trpc-errors";

import { answered, wentThrough } from "../offline/settled";
import { toastFailure, usePlatform } from "../platform";
import { useTRPC } from "../trpc";
import { SECRET_ANSWER } from "../trpc/one-time-secret";
import { READ_AT_EACH_OPENING } from "../trpc/read-status";
import { usePermissions } from "./use-permissions";

export type ShareExpiryPolicy = CreateHouseholdShareInputDto["expiresIn"];

/** A message and its values, for whichever app renders it; a date is its timestamp. */
export type ShareMessage = { key: string; values?: Record<string, number | string> };

/** What a share opens, in a list's words. */
export const householdShareWhat = (share: SharedWhat): ShareMessage[] => [
  ...(share.recipes ? [{ key: `${SHARE_WORDS}.what.recipes` }] : []),
  ...(share.mealPlan ? [{ key: `${SHARE_WORDS}.what.mealPlan` }] : []),
];

/** A row's facts: what the share opens, then how long it runs. */
export function householdShareFacts(share: HouseholdShareView): ShareMessage[] {
  const what = householdShareWhat(share);

  if (share.status === "invited")
    return [...what, { key: `${SHARE_WORDS}.durations.${share.expiryPolicy}` }];
  if (share.status !== "live") return what;

  return [
    ...what,
    share.expiresAt
      ? { key: `${SHARE_WORDS}.until`, values: { date: share.expiresAt.getTime() } }
      : { key: `${SHARE_WORDS}.durations.forever` },
  ];
}

/** A share's tag: an invite's hours left, or that the share expired, which warns. */
export type ShareTag = ShareMessage & { expired: boolean };

/** A share's tag at `now`; none while it runs. */
export function householdShareTag(share: HouseholdShareView, now: number): ShareTag | null {
  if (share.status === "expired") return { key: `${SHARE_WORDS}.expired`, expired: true };
  if (share.status !== "invited") return null;

  // Rounded, as the clock runs up to a minute behind: a fresh invite reads 24 h, never 25.
  const hours = Math.max(1, Math.round((share.inviteExpiresAt.getTime() - now) / 3_600_000));

  return { key: `${SHARE_WORDS}.hoursLeft`, values: { hours }, expired: false };
}

/** The End share confirm's title and message for a share on `side`. */
export function householdShareEndCopy(
  share: HouseholdShareView,
  side: "given" | "received"
): { title: ShareMessage; message: ShareMessage } {
  const copy = `${SHARE_SETTINGS}.endModal.${share.status === "invited" ? "invite" : side}`;

  return {
    title: { key: `${copy}Title`, values: { name: share.householdName ?? "" } },
    message: { key: `${copy}Message` },
  };
}

/** Whether the reader may accept an invite, which only its household's admin can, and the note
 * telling anyone else who to ask. */
export function shareInviteAcceptance(view: ShareInviteViewDto | undefined): {
  canAccept: boolean;
  onlyAdmin: ShareMessage | null;
} {
  if (view?.state !== "open") return { canAccept: false, onlyAdmin: null };
  if (view.adminName === null) return { canAccept: true, onlyAdmin: null };

  return {
    canAccept: false,
    onlyAdmin: view.adminName
      ? { key: `${SHARE_SETTINGS}.invite.onlyAdmin`, values: { name: view.adminName } }
      : { key: `${SHARE_SETTINGS}.invite.onlyAdminUnnamed` },
  };
}

/** A shared message through the page's own `translate`, and a share's facts as one line. */
export function shareText(translate: (key: string, values?: ShareMessage["values"]) => string) {
  const say = (message: ShareMessage) => translate(message.key, message.values);

  return {
    say,
    facts: (share: HouseholdShareView) => householdShareFacts(share).map(say).join(" · "),
  };
}

/** A share as a list shows it, with where it stands now. */
export type HouseholdShareView = HouseholdShareDto & { status: HouseholdShareStatus };

export const SHARE_INVITE_REFUSAL_COPY: Record<ShareInviteRefusal, string> = {
  gone: `${SHARE_WORDS}.refused.gone`,
  used: `${SHARE_WORDS}.refused.used`,
  expired: `${SHARE_WORDS}.refused.expired`,
  own: `${SHARE_WORDS}.refused.own`,
  already: `${SHARE_WORDS}.refused.already`,
  "not-admin": `${SHARE_WORDS}.refused.notAdmin`,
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

/** Whether a share may open recipes: not under the Everyone policy (`everyoneSees`), where all
 * see them; neither until the policy is read. */
export function useRecipeSharing(): { canShare: boolean; everyoneSees: boolean } {
  const known = usePermissions((permissions) => permissions.householdId !== null);
  const everyone = usePermissions((permissions) => permissions.recipePolicy.view === "everyone");

  return { canShare: known && !everyone, everyoneSees: known && everyone };
}

/** A new share's choice of what it opens: recipes too, once they may be shared. */
export function useNewShareWhat() {
  const { canShare } = useRecipeSharing();
  const [what, setWhat] = useState<SharedWhat>({ recipes: true, mealPlan: true });

  return [{ ...what, recipes: what.recipes && canShare }, setWhat] as const;
}

/** What an invite link's page shows the signed-in reader, read at each opening: a used or ended
 * invite says so at once. */
export function useShareInviteQuery(token: string) {
  const trpc = useTRPC();

  return useQuery({
    ...trpc.householdShares.invite.queryOptions({ token }),
    ...READ_AT_EACH_OPENING,
    retry: false,
  });
}

type ShareRef = Pick<HouseholdShareDto, "id" | "version">;

/** The admin's writes on the household's shares; each resolves whether it went through. */
export function useHouseholdShareMutations() {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const { toast } = usePlatform();
  const reread = () =>
    void queryClient.invalidateQueries({ queryKey: trpc.householdShares.list.queryKey() });
  // A refusal says only that the action did not happen.
  const failed = (copy: string, error: unknown) => {
    reread();
    toastFailure(toast, error, () =>
      toast.show({ severity: "danger", title: toast.translate(copy) })
    );
  };
  const options = (copy: string) => ({
    onSuccess: reread,
    onError: (error: unknown) => failed(copy, error),
  });

  const create = useMutation(
    trpc.householdShares.create.mutationOptions({
      ...SECRET_ANSWER,
      ...options(`${SHARE_WORDS}.failed.create`),
    })
  );
  const renew = useMutation(
    trpc.householdShares.renewInvite.mutationOptions({
      ...SECRET_ANSWER,
      ...options(`${SHARE_WORDS}.failed.invite`),
    })
  );
  const change = useMutation(
    trpc.householdShares.change.mutationOptions(options(`${SHARE_WORDS}.failed.change`))
  );
  const extend = useMutation(
    trpc.householdShares.extend.mutationOptions(options(`${SHARE_WORDS}.failed.extend`))
  );
  const end = useMutation(
    trpc.householdShares.end.mutationOptions(options(`${SHARE_WORDS}.failed.end`))
  );
  const accept = useMutation(
    trpc.householdShares.accept.mutationOptions({
      onSuccess: () => {
        reread();
        toast.show({
          severity: "success",
          title: toast.translate(`${SHARE_WORDS}.accepted`),
        });
      },
      onError: (error) => {
        const refusal = refusalOf(error, SHARE_INVITE_REFUSAL_COPY);

        failed(
          refusal ? SHARE_INVITE_REFUSAL_COPY[refusal] : `${SHARE_WORDS}.failed.accept`,
          error
        );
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
