import React, { useEffect, useState } from "react";
import { Card } from "@/components/card";
import { destructiveAction } from "@/components/modal-header";
import { OfflineCapsule } from "@/components/offline-capsule";
import { SectionLabel } from "@/components/section-label";
import { FitSheet } from "@/components/sheet";
import { useConfirm } from "@/hooks/use-confirm";
import { useText } from "@/lib/i18n/use-text";
import { useServerUrl } from "@/lib/network/server-url";
import { useLocalSearchParams, useNavigation, useRouter } from "expo-router";

import type { HouseholdShareView } from "@norish/shared-react/reader";
import type { HouseholdShareDto } from "@norish/shared/contracts/dto/household-shares";
import type { ExpiryPolicy } from "@norish/shared/lib/expiry-policies";
import { useConnectivity } from "@norish/shared-react/offline/react";
import {
  useHousehold,
  useHouseholdShareMutations,
  useHouseholdShares,
} from "@norish/shared-react/reader";

import type { What } from "../components/share-facts";
import { endCopy } from "../components/household-shares";
import {
  CheckedWhat,
  DurationRow,
  EndsRow,
  InviteFacts,
  WhatSwitches,
} from "../components/share-facts";
import { InviteLinkBody } from "./household-share-new-screen";

const SHARES = "settings.household.shares";

type Side = "given" | "received";

/** One share's sheet: an invite, the admin's manage or extend form, or a share only looked at. */
export function HouseholdShareScreen() {
  const { id, side: sideParam } = useLocalSearchParams<{ id: string; side: string }>();
  const side: Side = sideParam === "received" ? "received" : "given";
  const router = useRouter();
  const navigation = useNavigation();
  const { given, received, isRead } = useHouseholdShares();
  const share = (side === "received" ? received : given).find((each) => each.id === id);

  // Ended elsewhere, or gone with a merge: the sheet closes.
  useEffect(() => {
    if (isRead && !share && navigation.isFocused()) router.back();
  }, [isRead, share, navigation, router]);

  return share ? (
    <ShareSheet key={`${share.id}:${share.version}`} share={share} side={side} />
  ) : null;
}

function ShareSheet({ share, side }: { share: HouseholdShareView; side: Side }) {
  const text = useText();
  const router = useRouter();
  const toUrl = useServerUrl();
  const confirm = useConfirm();
  const { isOffline } = useConnectivity();
  const { isAdmin } = useHousehold();
  const { renewInvite, changeShare, extendShare, endShare, pending } = useHouseholdShareMutations();
  const [what, setWhat] = useState<What>({ recipes: share.recipes, mealPlan: share.mealPlan });
  const [extendFor, setExtendFor] = useState<ExpiryPolicy>(share.expiryPolicy);
  const [invite, setInvite] = useState<{ url: string; share: HouseholdShareDto } | null>(null);
  const copy = endCopy(share, side);
  const end = destructiveAction(text(`${SHARES}.endShare`), () =>
    confirm({
      title: text(`${SHARES}.endModal.${copy}Title`, { name: share.householdName ?? "" }),
      message: text(`${SHARES}.endModal.${copy}Message`),
      confirmLabelId: `${SHARES}.endModal.confirm`,
      onConfirm: () => void endShare(share),
    })
  );
  const secondary = isAdmin && !isOffline ? [{ ...end, symbol: "link" as const }] : [];
  const done = () => router.back();
  const subtitle = share.acceptedAt
    ? text(`${SHARES}.since`, { date: share.acceptedAt.getTime() })
    : undefined;
  const title = share.householdName ?? text(`${SHARES}.inviteLink`);

  if (share.status === "invited") {
    return (
      <FitSheet
        confirm={
          isAdmin && !invite
            ? {
                label: text(`${SHARES}.newInviteLink`),
                disabled: isOffline || pending.renew,
                onPress: async () => {
                  const answer = await renewInvite(share);

                  if (answer) setInvite({ url: toUrl(answer.url), share: answer.share });
                },
              }
            : { label: text("common.actions.done"), onPress: done }
        }
        name="settings-household-share"
        secondary={invite ? [] : secondary}
        title={title}
      >
        <OfflineCapsule />
        {invite ? (
          <InviteLinkBody share={invite.share} url={invite.url} />
        ) : (
          <InviteFacts share={share} />
        )}
      </FitSheet>
    );
  }

  if (side === "given" && isAdmin) {
    const expired = share.status === "expired";
    const changed = what.recipes !== share.recipes || what.mealPlan !== share.mealPlan;
    const save = async () => {
      const went = expired
        ? await extendShare(share, extendFor, what)
        : await changeShare(share, what);

      if (went) done();
    };

    return (
      <FitSheet
        confirm={{
          label: text(expired ? `${SHARES}.extend` : `${SHARES}.save`),
          disabled:
            isOffline ||
            pending.change ||
            pending.extend ||
            !(what.recipes || what.mealPlan) ||
            (!expired && !changed),
          onPress: save,
        }}
        name="settings-household-share"
        secondary={secondary}
        subtitle={subtitle}
        title={title}
      >
        <OfflineCapsule />
        <SectionLabel>{text(`${SHARES}.sharedLabel`)}</SectionLabel>
        <WhatSwitches what={what} onChange={setWhat} />
        <Card>
          <EndsRow first share={share} />
          {expired ? (
            <DurationRow
              label={text(`${SHARES}.extendFor`)}
              testID="household-share-extend"
              value={extendFor}
              onChange={setExtendFor}
            />
          ) : null}
        </Card>
      </FitSheet>
    );
  }

  return (
    <FitSheet
      confirm={{ label: text("common.actions.done"), onPress: done }}
      name="settings-household-share"
      secondary={secondary}
      subtitle={subtitle}
      title={title}
    >
      <SectionLabel>
        {text(side === "received" ? `${SHARES}.theyShare` : `${SHARES}.sharedLabel`)}
      </SectionLabel>
      <Card>
        <CheckedWhat share={share} />
      </Card>
      <Card>
        <EndsRow first share={share} />
      </Card>
    </FitSheet>
  );
}
