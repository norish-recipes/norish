import type { HeaderAction, HeaderConfirm } from "@/components/modal-header";
import React from "react";
import { Card, CardRow } from "@/components/card";
import { destructiveAction } from "@/components/modal-header";
import { Pill } from "@/components/pill";
import { SHARE_STATUS_TONE, ShareLinkCard, shareUrl } from "@/components/share-link-sheet";
import { FitSheet } from "@/components/sheet";
import { useCloseWhenGone } from "@/hooks/use-close-when-gone";
import { useCopyToClipboard } from "@/hooks/use-copy-to-clipboard";
import { useText } from "@/lib/i18n/use-text";
import { useServerUrl } from "@/lib/network/server-url";
import { shareEnding } from "@/lib/share-subtitle";
import { useLocalSearchParams } from "expo-router";
import { useIntl } from "react-intl";

import type { ShareLinkInventoryDto } from "@norish/shared/contracts/dto/share-links";
import { useConnectivity } from "@norish/shared-react/offline/react";
import {
  revokeIsFinal,
  shareLinkActions,
  useMyShareLinksQuery,
  useShareLinkMutations,
  useShareLinkUrl,
} from "@norish/shared-react/recipes";

import { useConfirmedWrite } from "../hooks/use-confirmed-write";
import { settingsWrite } from "../utils/settings-write";

/** One share link's panel from Settings; closes once the link is gone. */
export function ShareLinkScreen() {
  const { id = "" } = useLocalSearchParams<{ id: string }>();
  const read = useMyShareLinksQuery();
  const share = read.shares.find((each) => each.id === id);

  useCloseWhenGone(read.answered && !share);

  return share ? <LinkPanel share={share} /> : null;
}

/** A working link: its address and end, Copy link in the header and Share, Revoke and Delete link
 * in its menu. An ended one: its status, Reactivate where it may come back, and the red bin. */
function LinkPanel({ share }: { share: ShareLinkInventoryDto }) {
  const text = useText();
  const intl = useIntl();
  const toUrl = useServerUrl();
  const confirmedWrite = useConfirmedWrite();
  const { isOffline } = useConnectivity();
  const { revokeShare, reactivateShare, deleteShare } = useShareLinkMutations(null);
  const { copy, copied } = useCopyToClipboard();
  const actions = shareLinkActions(share);
  // Only the server knows the address, so offline there is none to copy or share.
  const stored = useShareLinkUrl(share.id, actions.includes("copy") && !isOffline);
  const url = stored ? toUrl(stored) : null;
  const t = (id: string, values?: Record<string, string>) =>
    text(`recipes.sharePanel.${id}`, values);
  const date = (value: Date) => intl.formatDate(value, { month: "short", day: "numeric" });
  const modal = "settings.user.shareLinks";

  const secondary: HeaderAction[] = [
    ...(url
      ? [
          {
            label: text("recipes.actions.share"),
            symbol: "square.and.arrow.up" as const,
            onPress: () => shareUrl(url),
          },
        ]
      : []),
    ...(actions.includes("revoke")
      ? [
          {
            label: text(`${modal}.revokeModal.confirm`),
            symbol: "pause" as const,
            disabled: isOffline,
            onPress: confirmedWrite({
              title: text(`${modal}.revokeModal.title`),
              message: text(
                `${modal}.revokeModal.${revokeIsFinal(share) ? "finalMessage" : "message"}`,
                { name: share.name }
              ),
              confirmLabelId: `${modal}.revokeModal.confirm`,
              destructive: false,
              send: () => revokeShare(share.id, share.version),
              key: `revoke:${share.id}`,
            }),
          },
        ]
      : []),
    {
      ...destructiveAction(
        text(`${modal}.deleteModal.confirm`),
        confirmedWrite({
          title: text(`${modal}.deleteModal.title`),
          message: text(`${modal}.deleteModal.message`, { name: share.name }),
          confirmLabelId: `${modal}.deleteModal.confirm`,
          send: () => deleteShare(share.id, share.version),
          key: `delete:${share.id}`,
        })
      ),
      disabled: isOffline,
    },
  ];
  const confirm: HeaderConfirm | undefined = actions.includes("copy")
    ? {
        label: text(copied === null ? "recipes.sharePanel.copyLinkButton" : "common.status.copied"),
        // Held until the address is read.
        onPress: url
          ? () =>
              copy(url, {
                message: "recipes.sharePanel.copySuccess",
                failed: "recipes.sharePanel.copyFailed",
              })
          : undefined,
      }
    : actions.includes("reactivate")
      ? {
          label: text(`${modal}.reactivateModal.confirm`),
          disabled: isOffline,
          onPress: settingsWrite(
            () => reactivateShare(share.id, share.version),
            `reactivate:${share.id}`
          ),
        }
      : undefined;
  const active = share.status === "active";

  return (
    <FitSheet confirm={confirm} name="settings-share-link" secondary={secondary} title={share.name}>
      {active ? <ShareLinkCard share={share} url={url} /> : null}
      <Card>
        {active ? null : (
          <CardRow first label={text("settings.user.details.status")}>
            <Pill size="tag" tone={SHARE_STATUS_TONE[share.status]}>
              {shareEnding(share, t, date) || t(`status.${share.status}`)}
            </Pill>
          </CardRow>
        )}
        <CardRow
          first={active}
          label={text("settings.user.details.shared")}
          value={t(`kinds.${share.target.kind}`)}
        />
        <CardRow label={text("settings.user.details.created")} value={date(share.createdAt)} />
        <CardRow
          label={text("settings.user.details.lastOpened")}
          value={share.lastAccessedAt ? date(share.lastAccessedAt) : t("never")}
        />
      </Card>
    </FitSheet>
  );
}
