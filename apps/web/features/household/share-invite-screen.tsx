"use client";

import { useRouter } from "next/navigation";
import { EmptyState } from "@/components/shared/empty-state";
import { HouseholdMark } from "@/components/shared/household-mark";
import { ListFrame } from "@/components/shared/list-row";
import { OpenInApp } from "@/components/shared/open-in-app";
import { CheckIcon, InformationCircleIcon, LinkSlashIcon } from "@heroicons/react/24/outline";
import { Button, Card, Skeleton } from "@heroui/react";
import { useFormatter, useTranslations } from "next-intl";

import {
  SHARE_INVITE_REFUSAL_COPY,
  SHARE_SETTINGS,
  SHARE_WORDS,
  shareInviteAcceptance,
  shareText,
  useHouseholdShareMutations,
  useShareClock,
  useShareInviteQuery,
} from "@norish/shared-react/reader";
import { resolveExpiresAt } from "@norish/shared/lib/expiry-policies";

function Checked({ label }: { label: string }) {
  return (
    <li className="flex min-h-12 items-center gap-3 px-4">
      <span className="flex-1">{label}</span>
      <CheckIcon aria-hidden className="text-accent-text size-4.5" />
    </li>
  );
}

/** A Household Share invite: who shares what and for how long; only the admin can accept, and
 * leaving the page declines. */
export function ShareInviteScreen({ token }: { token: string }) {
  const t = useTranslations(SHARE_SETTINGS);
  const tw = useTranslations(SHARE_WORDS);
  const { say } = shareText(useTranslations());
  const tAll = useTranslations();
  const format = useFormatter();
  const router = useRouter();
  const now = useShareClock();
  const { data: view, isError } = useShareInviteQuery(token);
  const { acceptInvite, pending } = useHouseholdShareMutations();
  const { canAccept, onlyAdmin } = shareInviteAcceptance(view);
  const toHousehold = () => router.push("/settings/household");

  if (isError || view?.state === "refused") {
    return (
      <EmptyState
        data-testid="share-invite-refused"
        icon={LinkSlashIcon}
        title={tAll(SHARE_INVITE_REFUSAL_COPY[view?.state === "refused" ? view.refusal : "gone"])}
        variant="page"
      />
    );
  }

  const ends = view ? resolveExpiresAt(view.expiryPolicy, new Date(now)) : null;

  return (
    <div className="flex flex-col items-center gap-4 px-4 py-12 md:py-20">
      <Card className="w-full max-w-md" data-testid="share-invite">
        <Card.Content className="gap-5 p-3">
          <div className="flex flex-col items-center gap-1.5 text-center">
            <HouseholdMark size="lg" />
            {view ? (
              <>
                <h1 className="mt-2.5 text-xl font-bold">{view.sharingHouseholdName}</h1>
                <p className="text-muted">
                  {t("invite.wantsToShare", { name: view.receivingHouseholdName })}
                </p>
              </>
            ) : (
              <Skeleton className="mt-2.5 h-7 w-40 rounded-lg" />
            )}
          </div>
          {view ? (
            <ListFrame>
              {view.recipes ? <Checked label={t("recipesAndCookbooks")} /> : null}
              {view.mealPlan ? <Checked label={tw("what.mealPlan")} /> : null}
              <li className="flex min-h-12 items-center gap-3 px-4">
                <span className="text-muted flex-1">{t("for")}</span>
                <span>
                  {ends
                    ? t("invite.forUntil", {
                        duration: tw(`durations.${view.expiryPolicy}`),
                        date: format.dateTime(ends, { dateStyle: "medium" }),
                      })
                    : tw("durations.forever")}
                </span>
              </li>
            </ListFrame>
          ) : null}
          {onlyAdmin ? (
            <p className="bg-surface-secondary text-muted flex items-start gap-2.5 rounded-2xl px-3.5 py-3 text-sm">
              <InformationCircleIcon aria-hidden className="size-4.5 shrink-0" />
              <span data-testid="share-invite-admin-only">{say(onlyAdmin)}</span>
            </p>
          ) : null}
          <div className="flex gap-2">
            <Button size="lg" variant="tertiary" onPress={toHousehold}>
              {t("invite.decline")}
            </Button>
            <span className="flex-1" />
            <Button
              data-testid="share-invite-accept"
              isDisabled={!canAccept}
              isPending={pending.accept}
              size="lg"
              variant="primary"
              onPress={async () => {
                if (await acceptInvite(token)) toHousehold();
              }}
            >
              <CheckIcon className="size-4" />
              {t("invite.accept")}
            </Button>
          </div>
        </Card.Content>
      </Card>
      <OpenInApp />
    </div>
  );
}
