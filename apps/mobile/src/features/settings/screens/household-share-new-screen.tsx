import React, { useState } from "react";
import { Card } from "@/components/card";
import { CopyField } from "@/components/copy-field";
import { OfflineCapsule } from "@/components/offline-capsule";
import { SectionLabel } from "@/components/section-label";
import { FitSheet } from "@/components/sheet";
import { useText } from "@/lib/i18n/use-text";
import { useServerUrl } from "@/lib/network/server-url";
import { useRouter } from "expo-router";

import type { HouseholdShareDto } from "@norish/shared/contracts/dto/household-shares";
import type { ExpiryPolicy } from "@norish/shared/lib/expiry-policies";
import { useConnectivity } from "@norish/shared-react/offline/react";
import { useCanShareRecipes, useHouseholdShareMutations } from "@norish/shared-react/reader";

import type { What } from "../components/share-facts";
import { DurationRow, InviteFacts, WhatSwitches } from "../components/share-facts";

const SHARES = "settings.household.shares";

/** A new invite's link and facts; the link is shown only here, once. */
export function InviteLinkBody({ url, share }: { url: string; share: HouseholdShareDto }) {
  const text = useText();

  return (
    <>
      <InviteFacts share={share} />
      <CopyField
        link
        copied="recipes.sharePanel.copySuccess"
        failed="recipes.sharePanel.copyFailed"
        label={text("recipes.sharePanel.copyLink")}
        testID="household-share-invite-url"
        value={url}
      />
    </>
  );
}

/** The admin's new share: what and for how long, then the invite link it makes. */
export function HouseholdShareNewScreen() {
  const text = useText();
  const router = useRouter();
  const toUrl = useServerUrl();
  const { isOffline } = useConnectivity();
  const canShareRecipes = useCanShareRecipes();
  const { createShare, pending } = useHouseholdShareMutations();
  const [what, setWhat] = useState<What>({ recipes: canShareRecipes, mealPlan: true });
  const [expiresIn, setExpiresIn] = useState<ExpiryPolicy>("1month");
  const [invite, setInvite] = useState<{ url: string; share: HouseholdShareDto } | null>(null);
  const sent = { recipes: what.recipes && canShareRecipes, mealPlan: what.mealPlan };
  const create = async () => {
    const answer = await createShare({ ...sent, expiresIn });

    if (answer) setInvite({ url: toUrl(answer.url), share: answer.share });
  };

  if (invite) {
    return (
      <FitSheet
        confirm={{ label: text("common.actions.done"), onPress: () => router.back() }}
        name="settings-household-share-invite"
        title={text(`${SHARES}.inviteLink`)}
      >
        <InviteLinkBody share={invite.share} url={invite.url} />
      </FitSheet>
    );
  }

  return (
    <FitSheet
      closable={!pending.create}
      confirm={{
        label: text(`${SHARES}.createInvite`),
        disabled: isOffline || pending.create || !(sent.recipes || sent.mealPlan),
        onPress: create,
      }}
      name="settings-household-share-new"
      title={text(`${SHARES}.newShare`)}
    >
      <OfflineCapsule />
      <SectionLabel>{text(`${SHARES}.shareLabel`)}</SectionLabel>
      <WhatSwitches what={what} onChange={setWhat} />
      <Card>
        <DurationRow
          first
          label={text(`${SHARES}.for`)}
          testID="household-share-duration"
          value={expiresIn}
          onChange={setExpiresIn}
        />
      </Card>
    </FitSheet>
  );
}
