import React from "react";
import { View } from "react-native";
import { EmptyCard } from "@/components/empty-card";
import { HouseholdMark } from "@/components/household-mark";
import { Pill } from "@/components/pill";
import { SectionLabel } from "@/components/section-label";
import { useRouter } from "expo-router";

import type { HouseholdShareView } from "@norish/shared-react/reader";
import {
  householdShareTag,
  useHousehold,
  useHouseholdShareMutations,
  useHouseholdShares,
} from "@norish/shared-react/reader";

import type { SettingsRowAction } from "../utils/row-actions";
import { useConfirmedWrite } from "../hooks/use-confirmed-write";
import { useShareText } from "../hooks/use-share-text";
import { SettingsGroup } from "./settings-group";
import { SettingsRow } from "./settings-row";

type Side = "given" | "received";

const END = "settings.household.shares.endModal";

/** The End share confirm's copy for a share on `side`: an invite, a share given or received. */
export const endCopy = (share: HouseholdShareView, side: Side) =>
  share.status === "invited" ? "invite" : side;

function ShareRow({ share, side, now }: { share: HouseholdShareView; side: Side; now: number }) {
  const router = useRouter();
  const { text, say, facts } = useShareText();
  const { isAdmin } = useHousehold();
  const { endShare } = useHouseholdShareMutations();
  const confirmedWrite = useConfirmedWrite();
  const tag = householdShareTag(share, now);
  const open = () =>
    router.push({ pathname: "/settings/household-share", params: { id: share.id, side } });
  const copy = endCopy(share, side);
  const actions: SettingsRowAction[] = isAdmin
    ? [
        ...(side === "given" && share.status !== "invited"
          ? [
              {
                kind: "change" as const,
                label: text("settings.household.shares.change"),
                onPress: open,
              },
            ]
          : []),
        {
          kind: "unlink",
          label: text("settings.household.shares.endShare"),
          onPress: confirmedWrite({
            title: text(`${END}.${copy}Title`, { name: share.householdName ?? "" }),
            message: text(`${END}.${copy}Message`),
            confirmLabelId: `${END}.confirm`,
            send: () => endShare(share),
            key: `end:${share.id}`,
          }),
        },
      ]
    : [];

  return (
    <SettingsRow
      accessory="chevron"
      actions={actions}
      leading={<HouseholdMark invite={share.status === "invited"} />}
      menuLabel={share.householdName ?? text("settings.household.shares.inviteLink")}
      subtitle={facts(share)}
      testID={`settings-household-share-${side}`}
      title={share.householdName ?? text("settings.household.shares.inviteLink")}
      trailing={
        tag ? (
          <Pill size="tag" tone={share.status === "expired" ? "expired" : "default"}>
            {say(tag)}
          </Pill>
        ) : undefined
      }
      onPress={open}
    />
  );
}

/** One list under its label: its rows and the admin's Share row, else the empty card. */
function ShareList({
  title,
  empty,
  side,
  shares,
  now,
  children,
}: {
  title: string;
  empty: string;
  side: Side;
  shares: HouseholdShareView[];
  now: number;
  children?: React.ReactNode;
}) {
  if (shares.length === 0 && !children) {
    return (
      <View className="gap-1.5 pt-4">
        <SectionLabel>{title}</SectionLabel>
        <EmptyCard
          icon={side === "given" ? "share-outline" : "download-outline"}
          placement="sheet"
          testID={`settings-household-shares-${side}-empty`}
          title={empty}
        />
      </View>
    );
  }

  return (
    <SettingsGroup title={title}>
      {shares.map((share) => (
        <ShareRow key={share.id} now={now} share={share} side={side} />
      ))}
      {children}
    </SettingsGroup>
  );
}

/** "Shared with" and "Shared with us": members see both, only the admin acts. */
export function HouseholdShares() {
  const router = useRouter();
  const { text } = useShareText();
  const { isAdmin } = useHousehold();
  const { given, received, now } = useHouseholdShares();

  return (
    <>
      <ShareList
        empty={text("settings.household.shares.given.empty")}
        now={now}
        shares={given}
        side="given"
        title={text("settings.household.shares.given.title")}
      >
        {isAdmin ? (
          <SettingsRow
            write
            icon="add"
            testID="settings-household-share-create"
            title={text("settings.household.shares.shareWithHousehold")}
            onPress={() => router.push("/settings/household-share-new")}
          />
        ) : null}
      </ShareList>
      <ShareList
        empty={text("settings.household.shares.received.empty")}
        now={now}
        shares={received}
        side="received"
        title={text("settings.household.shares.received.title")}
      />
    </>
  );
}
