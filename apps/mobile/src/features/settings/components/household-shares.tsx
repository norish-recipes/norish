import React from "react";
import { View } from "react-native";
import { EmptyCard } from "@/components/empty-card";
import { HouseholdMark } from "@/components/household-mark";
import { SectionLabel } from "@/components/section-label";
import { useText } from "@/lib/i18n/use-text";
import { useRouter } from "expo-router";
import { Skeleton } from "heroui-native";

import type { HouseholdShareView } from "@norish/shared-react/reader";
import {
  householdShareEndCopy,
  SHARE_SETTINGS,
  shareText,
  useHousehold,
  useHouseholdShareMutations,
  useHouseholdShares,
} from "@norish/shared-react/reader";

import type { SettingsRowAction } from "../utils/row-actions";
import { useConfirmedWrite } from "../hooks/use-confirmed-write";
import { SettingsGroup } from "./settings-group";
import { SettingsRow } from "./settings-row";
import { ShareTagPill } from "./share-facts";

type Side = "given" | "received";

function ShareRow({ share, side }: { share: HouseholdShareView; side: Side }) {
  const router = useRouter();
  const text = useText();
  const { say, facts } = shareText(useText());
  const { isAdmin } = useHousehold();
  const { endShare } = useHouseholdShareMutations();
  const confirmedWrite = useConfirmedWrite();
  const open = () =>
    router.push({ pathname: "/settings/household-share", params: { id: share.id, side } });
  const copy = householdShareEndCopy(share, side);
  const actions: SettingsRowAction[] = isAdmin
    ? [
        ...(side === "given" && share.status !== "invited"
          ? [
              {
                kind: "change" as const,
                label: text(`${SHARE_SETTINGS}.change`),
                onPress: open,
              },
            ]
          : []),
        {
          kind: "unlink",
          label: text(`${SHARE_SETTINGS}.endShare`),
          onPress: confirmedWrite({
            title: say(copy.title),
            message: say(copy.message),
            confirmLabelId: `${SHARE_SETTINGS}.endModal.confirm`,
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
      menuLabel={share.householdName ?? text(`${SHARE_SETTINGS}.inviteLink`)}
      subtitle={facts(share)}
      testID={`settings-household-share-${side}`}
      title={share.householdName ?? text(`${SHARE_SETTINGS}.inviteLink`)}
      trailing={<ShareTagPill share={share} />}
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
  children,
}: {
  title: string;
  empty: string;
  side: Side;
  shares: HouseholdShareView[];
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
        <ShareRow key={share.id} share={share} side={side} />
      ))}
      {children}
    </SettingsGroup>
  );
}

/** "Shared with" and "Shared with us": members see both, only the admin acts. */
export function HouseholdShares() {
  const router = useRouter();
  const text = useText();
  const { isAdmin } = useHousehold();
  const { given, received, isRead, isLoading } = useHouseholdShares();

  // Nothing is known before the first read: the loading skeleton, as the page's own read shows.
  if (!isRead) {
    return isLoading ? (
      <View className="gap-1.5 pt-4" testID="settings-household-shares-loading">
        <Skeleton className="h-[150px] rounded-[22px]" />
      </View>
    ) : null;
  }

  return (
    <>
      <ShareList
        empty={text(`${SHARE_SETTINGS}.given.empty`)}
        shares={given}
        side="given"
        title={text(`${SHARE_SETTINGS}.given.title`)}
      >
        {isAdmin ? (
          <SettingsRow
            write
            icon="add"
            testID="settings-household-share-create"
            title={text(`${SHARE_SETTINGS}.shareWithHousehold`)}
            onPress={() => router.push("/settings/household-share-new")}
          />
        ) : null}
      </ShareList>
      <ShareList
        empty={text(`${SHARE_SETTINGS}.received.empty`)}
        shares={received}
        side="received"
        title={text(`${SHARE_SETTINGS}.received.title`)}
      />
    </>
  );
}
