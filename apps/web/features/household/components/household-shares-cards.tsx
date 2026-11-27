"use client";

import { useState } from "react";
import { SettingsCard } from "@/components/settings/settings-card";
import { ActionButton } from "@/components/shared/action-button";
import { EmptyState } from "@/components/shared/empty-state";
import { HouseholdMark } from "@/components/shared/household-mark";
import { ListFrame, ListRow } from "@/components/shared/list-row";
import { PlusIcon } from "@heroicons/react/16/solid";
import { InboxArrowDownIcon, ShareIcon } from "@heroicons/react/24/outline";
import { Chip } from "@heroui/react";
import { useTranslations } from "next-intl";

import type { HouseholdShareView } from "@norish/shared-react/reader";
import { householdShareTag, useHousehold, useHouseholdShares } from "@norish/shared-react/reader";

import type { SharePanelOpen } from "./household-share-panel";
import HouseholdSharePanel from "./household-share-panel";
import { useShareText } from "./use-share-text";

function ShareRows({
  shares,
  now,
  side,
  onOpen,
}: {
  shares: HouseholdShareView[];
  now: number;
  side: "given" | "received";
  onOpen: (share: HouseholdShareView) => void;
}) {
  const t = useTranslations("settings.household.shares");
  const { text, facts } = useShareText();

  return (
    <ListFrame>
      {shares.map((share) => {
        const tag = householdShareTag(share, now);

        return (
          <ListRow
            key={share.id}
            chevron
            badge={
              tag ? (
                <Chip
                  color={share.status === "expired" ? "warning" : "default"}
                  size="sm"
                  variant="soft"
                >
                  {text(tag)}
                </Chip>
              ) : null
            }
            data-testid={`household-share-${side}`}
            detail={facts(share)}
            leading={<HouseholdMark invite={share.status === "invited"} />}
            name={share.householdName ?? t("inviteLink")}
            onPress={() => onOpen(share)}
          />
        );
      })}
    </ListFrame>
  );
}

/** "Shared with" and "Shared with us": every member sees both, only the admin acts. */
export default function HouseholdSharesCards() {
  const t = useTranslations("settings.household.shares");
  const { isAdmin } = useHousehold();
  const { given, received, now } = useHouseholdShares();
  const [open, setOpen] = useState<SharePanelOpen | null>(null);

  return (
    <>
      <SettingsCard
        actions={
          isAdmin ? (
            <ActionButton
              action="create"
              data-testid="household-share-create"
              icon={PlusIcon}
              size="sm"
              onPress={() => setOpen({ kind: "create" })}
            >
              {t("share")}
            </ActionButton>
          ) : undefined
        }
        description={t("given.description")}
        icon={ShareIcon}
        title={t("given.title")}
      >
        {given.length === 0 ? (
          <EmptyState icon={ShareIcon} title={t("given.empty")} variant="row" />
        ) : (
          <ShareRows
            now={now}
            shares={given}
            side="given"
            onOpen={(share) => setOpen({ kind: "given", id: share.id })}
          />
        )}
      </SettingsCard>
      <SettingsCard
        description={t("received.description")}
        icon={InboxArrowDownIcon}
        title={t("received.title")}
      >
        {received.length === 0 ? (
          <EmptyState icon={InboxArrowDownIcon} title={t("received.empty")} variant="row" />
        ) : (
          <ShareRows
            now={now}
            shares={received}
            side="received"
            onOpen={(share) => setOpen({ kind: "received", id: share.id })}
          />
        )}
      </SettingsCard>
      <HouseholdSharePanel
        given={given}
        open={open}
        received={received}
        onOpen={setOpen}
        onClose={() => setOpen(null)}
      />
    </>
  );
}
