"use client";

import { useState } from "react";
import { SettingsCard } from "@/components/settings/settings-card";
import { SkeletonRows } from "@/components/settings/settings-skeleton";
import { ActionButton } from "@/components/shared/action-button";
import { EmptyState } from "@/components/shared/empty-state";
import { HouseholdMark } from "@/components/shared/household-mark";
import { ListFrame, ListRow } from "@/components/shared/list-row";
import { PlusIcon } from "@heroicons/react/16/solid";
import { InboxArrowDownIcon, ShareIcon } from "@heroicons/react/24/outline";
import { useTranslations } from "next-intl";

import type { HouseholdShareView } from "@norish/shared-react/reader";
import {
  SHARE_SETTINGS,
  shareText,
  useHousehold,
  useHouseholdShares,
} from "@norish/shared-react/reader";

import type { SharePanelOpen } from "./household-share-panel";
import HouseholdSharePanel, { ShareTagChip } from "./household-share-panel";

function ShareRows({
  shares,
  side,
  onOpen,
}: {
  shares: HouseholdShareView[];
  side: "given" | "received";
  onOpen: (share: HouseholdShareView) => void;
}) {
  const t = useTranslations(SHARE_SETTINGS);
  const { facts } = shareText(useTranslations());

  return (
    <ListFrame>
      {shares.map((share) => (
        <ListRow
          key={share.id}
          chevron
          badge={<ShareTagChip share={share} />}
          data-testid={`household-share-${side}`}
          detail={facts(share)}
          leading={<HouseholdMark invite={share.status === "invited"} />}
          name={share.householdName ?? t("inviteLink")}
          onPress={() => onOpen(share)}
        />
      ))}
    </ListFrame>
  );
}

/** "Shared with" and "Shared with us", each shown once it lists a household; the admin always
 * gets the first, for its Share button. Only the admin acts. */
export default function HouseholdSharesCards({ className }: { className: string }) {
  const t = useTranslations(SHARE_SETTINGS);
  const { isAdmin } = useHousehold();
  const { given, received, isRead } = useHouseholdShares();
  const [open, setOpen] = useState<SharePanelOpen | null>(null);
  const showsGiven = isAdmin || given.length > 0;

  return (
    <>
      {showsGiven || received.length > 0 ? (
        <div className={`flex min-w-0 flex-col gap-6 ${className}`}>
          {showsGiven ? (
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
              {!isRead ? (
                <SkeletonRows count={1} />
              ) : given.length === 0 ? (
                <EmptyState icon={ShareIcon} title={t("given.empty")} variant="row" />
              ) : (
                <ShareRows
                  shares={given}
                  side="given"
                  onOpen={(share) => setOpen({ kind: "given", id: share.id })}
                />
              )}
            </SettingsCard>
          ) : null}
          {received.length > 0 ? (
            <SettingsCard
              description={t("received.description")}
              icon={InboxArrowDownIcon}
              title={t("received.title")}
            >
              <ShareRows
                shares={received}
                side="received"
                onOpen={(share) => setOpen({ kind: "received", id: share.id })}
              />
            </SettingsCard>
          ) : null}
        </div>
      ) : null}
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
