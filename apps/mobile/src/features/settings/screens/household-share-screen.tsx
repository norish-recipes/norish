import React, { useEffect, useState } from "react";
import { Card } from "@/components/card";
import { OfflineCapsule } from "@/components/offline-capsule";
import { SectionLabel } from "@/components/section-label";
import { FitSheet } from "@/components/sheet";
import { useConfirm } from "@/hooks/use-confirm";
import { useText } from "@/lib/i18n/use-text";
import { useServerUrl } from "@/lib/network/server-url";
import { useLocalSearchParams, useNavigation, useRouter } from "expo-router";

import type { HouseholdShareView } from "@norish/shared-react/reader";
import type {
  HouseholdShareDto,
  SharedWhatDto as What,
} from "@norish/shared/contracts/dto/household-shares";
import type { ExpiryPolicy } from "@norish/shared/lib/expiry-policies";
import { useConnectivity } from "@norish/shared-react/offline/react";
import {
  householdShareEndCopy,
  SHARE_SETTINGS as SHARES,
  shareText,
  useHousehold,
  useHouseholdShareMutations,
  useHouseholdShares,
} from "@norish/shared-react/reader";

import { SettingsGroup } from "../components/settings-group";
import { SettingsRow } from "../components/settings-row";
import {
  CheckedWhat,
  DurationRow,
  EndsRow,
  InviteFacts,
  WhatSwitches,
} from "../components/share-facts";
import { InviteLinkBody } from "./household-share-new-screen";

type Side = "given" | "received";

/** A renewed invite's link, shown once until the sheet closes. */
type Invite = { url: string; share: HouseholdShareDto };

/** One share's sheet: an invite, the admin's manage or extend form, or a share only looked at. */
export function HouseholdShareScreen() {
  const { id, side: sideParam } = useLocalSearchParams<{ id: string; side: string }>();
  const side: Side = sideParam === "received" ? "received" : "given";
  const router = useRouter();
  const navigation = useNavigation();
  const { given, received, isRead } = useHouseholdShares();
  const share = (side === "received" ? received : given).find((each) => each.id === id);
  // Held here, as the renewal's new version remounts the sheet below.
  const [invite, setInvite] = useState<Invite | null>(null);

  // Ended elsewhere, or gone with a merge: the sheet closes.
  useEffect(() => {
    if (isRead && !share && navigation.isFocused()) router.back();
  }, [isRead, share, navigation, router]);

  return share ? (
    <ShareSheet
      key={`${share.id}:${share.version}`}
      invite={invite}
      share={share}
      side={side}
      onInvite={setInvite}
    />
  ) : null;
}

function ShareSheet({
  share,
  side,
  invite,
  onInvite,
}: {
  share: HouseholdShareView;
  side: Side;
  invite: Invite | null;
  onInvite: (invite: Invite) => void;
}) {
  const text = useText();
  const router = useRouter();
  const toUrl = useServerUrl();
  const confirm = useConfirm();
  const { isOffline } = useConnectivity();
  const { isAdmin } = useHousehold();
  const { renewInvite, changeShare, extendShare, endShare, pending } = useHouseholdShareMutations();
  const [what, setWhat] = useState<What>({ recipes: share.recipes, mealPlan: share.mealPlan });
  const [extendFor, setExtendFor] = useState<ExpiryPolicy>(share.expiryPolicy);
  const { say } = shareText(useText());
  const copy = householdShareEndCopy(share, side);
  // Written out at the sheet's foot, as Leave household is on the household screen.
  const end =
    isAdmin && !isOffline ? (
      <SettingsGroup className="pt-[30px]">
        <SettingsRow
          centred
          danger
          write
          icon="unlink-outline"
          testID="household-share-end"
          title={text(`${SHARES}.endShare`)}
          onPress={() =>
            confirm({
              title: say(copy.title),
              message: say(copy.message),
              confirmLabelId: `${SHARES}.endModal.confirm`,
              onConfirm: () => void endShare(share),
            })
          }
        />
      </SettingsGroup>
    ) : null;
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

                  if (answer) onInvite({ url: toUrl(answer.url), share: answer.share });
                },
              }
            : { label: text("common.actions.done"), onPress: done }
        }
        name="settings-household-share"
        title={title}
      >
        <OfflineCapsule />
        {invite ? (
          <InviteLinkBody share={invite.share} url={invite.url} />
        ) : (
          <>
            <InviteFacts share={share} />
            {end}
          </>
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
        {end}
      </FitSheet>
    );
  }

  return (
    <FitSheet
      confirm={{ label: text("common.actions.done"), onPress: done }}
      name="settings-household-share"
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
      {end}
    </FitSheet>
  );
}
