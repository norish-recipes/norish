import React from "react";
import { useText } from "@/lib/i18n/use-text";
import { useRouter } from "expo-router";

import {
  adminViewOf,
  leaveWarns,
  useHousehold,
  useHouseholdCacheHelpers,
  useHouseholdMutations,
} from "@norish/shared-react/reader";

import { HouseholdShares } from "../components/household-shares";
import { JoinCodeCard } from "../components/join-code-card";
import { JoinHouseholdForm } from "../components/join-household-form";
import { MembersList } from "../components/members-list";
import { ReadBody } from "../components/read-body";
import { SettingsGroup } from "../components/settings-group";
import { SettingsPage } from "../components/settings-page";
import { SettingsRow } from "../components/settings-row";
import { useConfirmedWrite } from "../hooks/use-confirmed-write";
import { readState } from "../utils/read-state";

/** Household: the members, the shares given and received, join code and Leave; a household of one
 * shows just you, its shares, its join code and a code to join another. Leaving or being removed
 * lands here as a new household of one. */
export function HouseholdScreen() {
  const text = useText();
  const confirmedWrite = useConfirmedWrite();
  const router = useRouter();
  const { household, currentUserId, isAdmin, canRename, isLoading, error } = useHousehold();
  const { invalidate } = useHouseholdCacheHelpers();
  const { leaveHousehold } = useHouseholdMutations();
  // currentUserId comes with every answer, so it marks a read that succeeded.
  const page = readState({
    held: household !== null,
    answered: currentUserId !== undefined,
    isLoading,
    error,
  });
  const admin = adminViewOf(household, currentUserId);

  const confirmLeave = (held: NonNullable<typeof household>) => {
    const warning = leaveWarns({ isAdmin, otherMemberCount: held.users.length - 1 })
      ? `\n\n${text("settings.household.info.leaveModal.adminWarning")}`
      : "";

    return confirmedWrite({
      title: text("settings.household.info.leaveModal.title"),
      message: `${text("settings.household.info.leaveModal.confirmMessage", { name: held.name })}\n\n${text("settings.household.info.leaveModal.goesAndStays")}${warning}`,
      confirmLabelId: "settings.household.info.leaveModal.confirmButton",
      send: () => leaveHousehold(held.id),
      key: "leave",
    });
  };

  // Only the name; the admin opens the rename from it.
  const nameRow = household ? (
    <SettingsGroup className="pt-1">
      <SettingsRow
        icon="home-outline"
        testID="settings-household-name"
        title={household.name}
        onPress={canRename ? () => router.push("/settings/household-name") : undefined}
      />
    </SettingsGroup>
  ) : null;

  return (
    <SettingsPage testID="settings-household-screen" title={text("settings.tabs.household")}>
      <ReadBody empty={null} name="settings-household" state={page} onRetry={invalidate}>
        {household && household.users.length === 1 ? (
          <>
            {nameRow}
            <HouseholdShares />
            {admin ? <JoinCodeCard household={admin} /> : null}
            <JoinHouseholdForm />
          </>
        ) : household ? (
          <>
            {nameRow}
            <MembersList currentUserId={currentUserId} household={household} isAdmin={isAdmin} />
            <HouseholdShares />
            {admin ? <JoinCodeCard household={admin} /> : null}
            <SettingsGroup className="pt-[30px]">
              <SettingsRow
                centred
                danger
                write
                icon="log-out-outline"
                testID="settings-household-leave"
                title={text("settings.household.info.leaveButton")}
                onPress={confirmLeave(household)}
              />
            </SettingsGroup>
          </>
        ) : null}
      </ReadBody>
    </SettingsPage>
  );
}
