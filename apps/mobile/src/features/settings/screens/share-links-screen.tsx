import React from "react";
import { useCopyToClipboard } from "@/hooks/use-copy-to-clipboard";
import { useText } from "@/lib/i18n/use-text";
import { useServerUrl } from "@/lib/network/server-url";
import { shareEnding } from "@/lib/share-subtitle";
import { useIntl } from "react-intl";

import type { ShareLinkAction } from "@norish/shared-react/recipes";
import {
  revokeIsFinal,
  shareLinkActions,
  useMyShareLinksQuery,
  useShareLink,
  useShareLinkMutations,
} from "@norish/shared-react/recipes";

import { ConnectionList } from "../components/connection-list";
import { SettingsGroup } from "../components/settings-group";
import { SettingsPage } from "../components/settings-page";
import { SettingsRow } from "../components/settings-row";
import { useConfirmedWrite } from "../hooks/use-confirmed-write";

/** Share links: the Reader's public links, each saying what kind of thing it names, with its status; Copy link, confirmed in the
 * row, where the server kept it, and Revoke, Reactivate and Delete each behind a confirm. */
export function ShareLinksScreen() {
  const text = useText();
  const intl = useIntl();
  const confirmedWrite = useConfirmedWrite();
  const read = useMyShareLinksQuery();
  const { revokeShare, reactivateShare, deleteShare } = useShareLinkMutations(null);
  const date = (value: Date) => intl.formatDate(value, { dateStyle: "medium" });
  const readShareLink = useShareLink();
  const toUrl = useServerUrl();
  const { copy, copied } = useCopyToClipboard();
  // The link is read at the press and lives only until the clipboard has it. No link, or a share
  // gone since the list loaded, rereads the list.
  const copyLink = (shareId: string) =>
    copy(
      readShareLink(shareId)
        .then((path) => {
          if (path === null) throw new Error("No share link");

          return toUrl(path);
        })
        .catch((error: unknown) => {
          read.invalidate();
          throw error;
        }),
      { message: "recipes.sharePanel.copySuccess", key: shareId }
    );
  const sendAction: Record<
    Exclude<ShareLinkAction, "copy">,
    (id: string, version: number) => Promise<boolean>
  > = {
    revoke: revokeShare,
    reactivate: reactivateShare,
    delete: deleteShare,
  };

  return (
    <SettingsPage
      testID="settings-share-links-screen"
      title={text("settings.user.shareLinks.title")}
    >
      <ConnectionList
        count={read.shares.length}
        emptyIcon="link-outline"
        emptyTitle={text("settings.user.shareLinks.empty")}
        name="settings-share-links"
        read={read}
      >
        <SettingsGroup className="pt-1">
          {read.shares.map((share) => (
            <SettingsRow
              key={share.id}
              actions={shareLinkActions(share).map((action) => {
                if (action === "copy") {
                  return {
                    kind: action,
                    label: text("recipes.sharePanel.copyLink"),
                    onPress: () => void copyLink(share.id),
                  };
                }
                const modal = `settings.user.shareLinks.${action}Modal`;

                return {
                  kind: action,
                  label: text(`${modal}.confirm`),
                  onPress: confirmedWrite({
                    title: text(`${modal}.title`),
                    message: text(
                      action === "revoke" && revokeIsFinal(share)
                        ? `${modal}.finalMessage`
                        : `${modal}.message`,
                      { name: share.name }
                    ),
                    confirmLabelId: `${modal}.confirm`,
                    destructive: action === "delete",
                    send: () => sendAction[action](share.id, share.version),
                    key: `${action}:${share.id}`,
                  }),
                };
              })}
              icon="link-outline"
              menuLabel={share.name}
              subtitle={[
                text(`recipes.sharePanel.kinds.${share.target.kind}`),
                shareEnding(share, (id, values) => text(`recipes.sharePanel.${id}`, values), date),
              ]
                .filter(Boolean)
                .join(" · ")}
              testID={`settings-share-links-item-${share.id}`}
              title={share.name}
              // The row has no link to animate: it says Link copied in place of its status for a moment.
              value={
                copied === share.id
                  ? text("recipes.sharePanel.copySuccess")
                  : text(`recipes.sharePanel.status.${share.status}`)
              }
            />
          ))}
        </SettingsGroup>
      </ConnectionList>
    </SettingsPage>
  );
}
