"use client";

import { useState } from "react";
import ShareLinkStatusChip from "@/components/recipes/share-link-status-chip";
import DataTable from "@/components/settings/data-table";
import NewFeatureChip from "@/components/settings/new-feature-chip";
import { SettingsCard } from "@/components/settings/settings-card";
import { SkeletonRows } from "@/components/settings/settings-skeleton";
import { ActionButton, IconActionButton } from "@/components/shared/action-button";
import ConfirmModal from "@/components/shared/confirm-modal";
import { EmptyState } from "@/components/shared/empty-state";
import { shareLinkAddress, useCopyLink } from "@/components/shared/link-field";
import {
  ArrowTopRightOnSquareIcon,
  ClipboardDocumentIcon,
  PauseIcon,
  PlayIcon,
} from "@heroicons/react/16/solid";
import { LinkIcon } from "@heroicons/react/24/outline";
import { Chip } from "@heroui/react";
import { useFormatter, useTranslations } from "next-intl";

import type { ShareLinkMutations } from "@norish/shared-react/recipes";
import type {
  AdminShareLinkInventoryDto,
  ShareLinkInventoryDto,
} from "@norish/shared/contracts/dto/share-links";
import { revokeIsFinal, shareLinkActions, useShareLinkUrl } from "@norish/shared-react/recipes";

type ShareRow = ShareLinkInventoryDto | AdminShareLinkInventoryDto;
type ConfirmAction = {
  share: ShareRow;
  type: "revoke" | "reactivate" | "delete";
} | null;
type Props = {
  namespace: "settings.user.shareLinks" | "settings.admin.shareLinks";
  shares: ShareRow[];
  isLoading: boolean;
  mutations: ShareLinkMutations;
  showOwner?: boolean;
};
/** toLocaleString's fields, in the locale and zone next-intl gives server and browser alike. */
const DATE_AND_TIME = {
  year: "numeric",
  month: "numeric",
  day: "numeric",
  hour: "numeric",
  minute: "2-digit",
  second: "2-digit",
} as const;
/** Each confirm's button: Delete is the irreversible one, Revoke can be undone. */
const CONFIRM_BUTTONS = {
  revoke: { action: "remove", icon: PauseIcon, variant: "danger-soft" },
  reactivate: { action: "apply", icon: PlayIcon, variant: "primary" },
  delete: { action: "delete", variant: "danger" },
} as const;
function hasOwnerFields(share: ShareRow): share is AdminShareLinkInventoryDto {
  return "ownerId" in share;
}
export default function ShareLinksTableCard({
  namespace,
  shares,
  isLoading,
  mutations,
  showOwner = false,
}: Props) {
  const t = useTranslations(namespace);
  const tKinds = useTranslations("recipes.sharePanel.kinds");
  const tActions = useTranslations("common.actions");
  const format = useFormatter();
  const formatDate = (date: Date | null) =>
    date ? format.dateTime(new Date(date), DATE_AND_TIME) : "-";
  const { revokeShare, reactivateShare, deleteShare, isRevoking, isReactivating, isDeleting } =
    mutations;
  const [confirmAction, setConfirmAction] = useState<ConfirmAction>(null);
  const handleConfirm = () => {
    if (!confirmAction) return;
    if (confirmAction.type === "revoke")
      revokeShare(confirmAction.share.id, confirmAction.share.version);
    if (confirmAction.type === "reactivate")
      reactivateShare(confirmAction.share.id, confirmAction.share.version);
    if (confirmAction.type === "delete")
      deleteShare(confirmAction.share.id, confirmAction.share.version);
    setConfirmAction(null);
  };
  const linkActions = (share: ShareRow) => (
    <div className="flex gap-1">
      {/* An admin cannot read another account's link; the maker copies and opens their own. */}
      {!showOwner && share.status === "active" && share.hasLink ? (
        <StoredLinkActions shareId={share.id} />
      ) : null}
      {shareLinkActions(share).includes("revoke") ? (
        <IconActionButton
          action="edit"
          icon={PauseIcon}
          label={t("revokeModal.title")}
          size="sm"
          onPress={() => setConfirmAction({ share, type: "revoke" })}
        />
      ) : null}
      {shareLinkActions(share).includes("reactivate") ? (
        <IconActionButton
          action="edit"
          icon={PlayIcon}
          label={t("reactivateModal.title")}
          size="sm"
          onPress={() => setConfirmAction({ share, type: "reactivate" })}
        />
      ) : null}
      <IconActionButton
        action="delete"
        label={t("deleteModal.title")}
        size="sm"
        onPress={() => setConfirmAction({ share, type: "delete" })}
      />
    </div>
  );
  // An active link whose maker may no longer view what it names does not open.
  const status = (share: ShareRow) =>
    hasOwnerFields(share) && share.status === "active" && !share.makerMayView ? (
      <Chip size="sm" variant="soft">
        {t("inactive")}
      </Chip>
    ) : (
      <ShareLinkStatusChip status={share.status} />
    );
  // A phone keeps the name and the actions, the status and kind moving under the name; the rest
  // waits for a wider screen.
  const columns = [
    {
      key: "name",
      label: t("table.name"),
      isRowHeader: true,
      render: (share: ShareRow) => (
        <div className="flex flex-col items-start gap-1">
          <span>{share.name}</span>
          <span className="text-muted flex flex-wrap items-center gap-x-2 gap-y-1 text-sm sm:hidden">
            {status(share)}
            {tKinds(share.target.kind)}
          </span>
        </div>
      ),
    },
    {
      key: "kind",
      label: t("table.kind"),
      hideOnNarrow: true,
      render: (share: ShareRow) => tKinds(share.target.kind),
    },
    ...(showOwner
      ? [
          {
            key: "owner",
            label: t("table.owner"),
            hideOnNarrow: true,
            render: (share: ShareRow) =>
              hasOwnerFields(share) ? (share.ownerName ?? share.ownerId) : "-",
          },
        ]
      : []),
    { key: "status", label: t("table.status"), hideOnNarrow: true, render: status },
    {
      key: "created",
      label: t("table.created"),
      hideOnNarrow: true,
      render: (share: ShareRow) => formatDate(share.createdAt),
    },
    {
      key: "expires",
      label: t("table.expires"),
      hideOnNarrow: true,
      render: (share: ShareRow) => formatDate(share.expiresAt),
    },
    { key: "actions", label: t("table.actions"), render: linkActions },
  ];
  return (
    <>
      <SettingsCard
        badges={<NewFeatureChip showOnVersion="0.18.0" />}
        description={t("description")}
        empty={
          !isLoading && shares.length === 0 ? (
            <EmptyState icon={LinkIcon} title={t("empty")} variant="row" />
          ) : undefined
        }
        icon={LinkIcon}
        title={t("title")}
      >
        {isLoading ? (
          // The tab skeleton's row for this card.
          <SkeletonRows count={1} />
        ) : (
          <DataTable
            aria-label={t("title")}
            columns={columns}
            rowKey={(share) => share.id}
            rows={shares}
          />
        )}
      </SettingsCard>
      <ConfirmModal
        confirm={
          <ActionButton
            {...CONFIRM_BUTTONS[confirmAction?.type ?? "reactivate"]}
            isPending={isRevoking || isReactivating || isDeleting}
            onPress={handleConfirm}
          >
            {confirmAction ? t(`${confirmAction.type}Modal.confirm`) : tActions("confirm")}
          </ActionButton>
        }
        isOpen={!!confirmAction}
        title={confirmAction ? t(`${confirmAction.type}Modal.title`) : ""}
        onOpenChange={() => setConfirmAction(null)}
      >
        <p>
          {confirmAction
            ? t(
                confirmAction.type === "revoke" && revokeIsFinal(confirmAction.share)
                  ? "revokeModal.finalMessage"
                  : `${confirmAction.type}Modal.message`,
                {
                  name: confirmAction.share.name,
                }
              )
            : ""}
        </p>
      </ConfirmModal>
    </>
  );
}

/** Copy and open for a current link, once the server has read it back. */
function StoredLinkActions({ shareId }: { shareId: string }) {
  const t = useTranslations("recipes.sharePanel");
  const copy = useCopyLink();
  const path = useShareLinkUrl(shareId);

  if (!path) return null;
  const url = shareLinkAddress(path);

  return (
    <>
      <IconActionButton
        action="edit"
        icon={ClipboardDocumentIcon}
        label={t("copyLink")}
        size="sm"
        onPress={() => void copy(url)}
      />
      <IconActionButton
        action="edit"
        icon={ArrowTopRightOnSquareIcon}
        label={t("openLink")}
        size="sm"
        onPress={() => window.open(url, "_blank", "noopener,noreferrer")}
      />
    </>
  );
}
