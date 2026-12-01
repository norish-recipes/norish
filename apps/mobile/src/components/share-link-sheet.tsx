import type { HeaderAction, SheetActions } from "@/components/modal-header";
import type { MenuItem } from "@/components/native-menu";
import React, { useState } from "react";
import { Platform, Share, Text, View } from "react-native";
import { Card } from "@/components/card";
import { IconMenu } from "@/components/icon-menu";
import { Pill } from "@/components/pill";
import { SectionLabel } from "@/components/section-label";
import { Segmented } from "@/components/segmented";
import { SheetScrollView } from "@/components/sheet";
import { SliceHairline } from "@/components/slice-row";
import { useConfirm } from "@/hooks/use-confirm";
import { useCopyToClipboard } from "@/hooks/use-copy-to-clipboard";
import { useServerUrl } from "@/lib/network/server-url";
import { shareEnding } from "@/lib/share-subtitle";
import { Skeleton } from "heroui-native";
import { useIntl } from "react-intl";

import type {
  CreateShareLinkInputDto,
  ShareLinkSummaryDto,
  ShareLinkTargetDto,
} from "@norish/shared/contracts";
import { useConnectivity } from "@norish/shared-react/offline/react";
import {
  shareLinkActions,
  useShareLinkMutations,
  useShareLinksQuery,
  useShareLinkUrl,
} from "@norish/shared-react/recipes";

type Expiry = NonNullable<CreateShareLinkInputDto["expiresIn"]>;

const EXPIRIES: Expiry[] = ["1day", "1week", "1month", "1year", "forever"];

/** A link's status as a tag. */
export const SHARE_STATUS_TONE = {
  active: "active",
  expired: "expired",
  revoked: "warning",
} as const;

/** The link made this visit, as the create answered it, with its URL on this server. */
type MadeLink = ShareLinkSummaryDto & { url: string };

type ShareT = (id: string, values?: Record<string, string | number>) => string;

const useShareT = (): ShareT => {
  const intl = useIntl();

  return (id, values) => intl.formatMessage({ id: `recipes.sharePanel.${id}` }, values);
};

/** The system share sheet for a link: iOS shares a `url` as a link, Android reads only `message`. */
export const shareUrl = (url: string) =>
  void Share.share(Platform.OS === "ios" ? { url } : { message: url });

/** A link's status tag and when it ends, then its address in full, as a link panel shows it. */
export function ShareLinkCard({
  share,
  url,
}: {
  share: Pick<ShareLinkSummaryDto, "status" | "expiresAt" | "revokedAt" | "lastAccessedAt">;
  url: string | null;
}) {
  const intl = useIntl();
  const t = useShareT();
  const ending = shareEnding(share, t, (value) =>
    intl.formatDate(value, { month: "short", day: "numeric" })
  );

  return (
    <Card>
      <View className="gap-3 p-4">
        <View className="flex-row items-center gap-2.5">
          <Pill size="tag" tone={SHARE_STATUS_TONE[share.status]}>
            {t(`status.${share.status}`)}
          </Pill>
          {ending ? <Text className="text-muted text-sm">{ending}</Text> : null}
        </View>
        {url ? (
          <Text selectable className="text-foreground text-[17px] font-medium" testID="share-url">
            {url}
          </Text>
        ) : null}
      </View>
    </Card>
  );
}

/** An earlier link: when it was made, its status and end, and a menu of what it can do. Copy link
 * and Share wait for its address, read back from the server while it works. */
function ShareRow({
  target,
  name,
  share,
  first,
}: {
  target: ShareLinkTargetDto;
  name?: string | null;
  share: ReturnType<typeof useShareLinksQuery>["shares"][number];
  first: boolean;
}) {
  const intl = useIntl();
  const toUrl = useServerUrl();
  const { isOffline } = useConnectivity();
  // Never persisted and only the server knows it, so offline the row has no link and asks for none.
  const stored = useShareLinkUrl(
    share.id,
    share.status === "active" && share.hasLink && !isOffline
  );
  const url = stored ? toUrl(stored) : null;
  const { revokeShare, reactivateShare, deleteShare } = useShareLinkMutations(target);
  const { copy, copied } = useCopyToClipboard();
  const t = useShareT();
  const confirm = useConfirm();
  const date = (value: Date) => intl.formatDate(value, { month: "short", day: "numeric" });
  const active = share.status === "active";
  const ending = shareEnding(share, t, date);

  const items = shareLinkActions(share).flatMap((action): MenuItem[] => {
    switch (action) {
      case "copy":
        return url
          ? [
              {
                key: "copy",
                label: t("copyLinkButton"),
                systemImage: "doc.on.doc",
                onPress: () => void copy(url, { message: "recipes.sharePanel.copySuccess" }),
              },
              {
                key: "share",
                label: intl.formatMessage({ id: "recipes.actions.share" }),
                systemImage: "square.and.arrow.up",
                onPress: () => shareUrl(url),
              },
            ]
          : [];
      case "revoke":
        return [
          {
            key: "revoke",
            label: t("revokeModal.confirm"),
            systemImage: "pause",
            onPress: () => void revokeShare(share.id, share.version),
          },
        ];
      case "reactivate":
        return [
          {
            key: "reactivate",
            label: t("reactivateModal.confirm"),
            systemImage: "arrow.clockwise",
            onPress: () => void reactivateShare(share.id, share.version),
          },
        ];
      case "delete":
        // The confirm names the target, so Delete waits until its name is read.
        return name
          ? [
              {
                key: "delete",
                label: t("deleteModal.confirm"),
                systemImage: "trash",
                destructive: true,
                onPress: () =>
                  confirm({
                    title: t("deleteModal.title"),
                    message: t("deleteModal.message", { name }),
                    confirmLabelId: "recipes.sharePanel.deleteModal.confirm",
                    onConfirm: () => void deleteShare(share.id, share.version),
                  }),
              },
            ]
          : [];
    }
  });

  return (
    <View
      className="min-h-[60px] flex-row items-center gap-3 py-2.5 pr-3 pl-4"
      testID={`recipe-share-${share.id}`}
    >
      <SliceHairline first={first} />
      <View className="min-w-0 flex-1 gap-0.5">
        <Text className="text-foreground text-base" numberOfLines={1}>
          {t("linkCreated", { date: date(share.createdAt) })}
        </Text>
        {/* A copy says so here for a moment, in place of the status. */}
        <Text className="text-muted text-[13px]" numberOfLines={1}>
          {copied !== null ? (
            <Text className="text-accent-text font-semibold">{t("copySuccess")}</Text>
          ) : (
            <>
              <Text className={`font-semibold ${active ? "text-accent-text" : "text-warning-ink"}`}>
                {active ? t("status.active") : ending}
              </Text>
              {active && ending ? ` · ${ending}` : null}
            </>
          )}
        </Text>
      </View>
      {items.length > 0 ? (
        <IconMenu
          icon="ellipsis-horizontal"
          items={items}
          label={intl.formatMessage({ id: "recipes.actions.actionsLabel" })}
          testID={`recipe-share-${share.id}-menu`}
        />
      ) : null}
    </View>
  );
}

/** Before Create: when the new link expires, then the links made earlier. */
function ShareForm({
  target,
  name,
  expiresIn,
  setExpiresIn,
}: {
  target: ShareLinkTargetDto;
  name?: string | null;
  expiresIn: Expiry;
  setExpiresIn: (expiry: Expiry) => void;
}) {
  const { shares, isLoading } = useShareLinksQuery(target);
  const t = useShareT();
  const rows = shares.slice().sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());

  return (
    <SheetScrollView contentClassName="gap-2">
      <SectionLabel>{t("expiresAfter")}</SectionLabel>
      <Segmented
        segments={EXPIRIES.map((expiry) => ({
          value: expiry,
          label: t(`expiryOptions.${expiry}`),
          testID: `recipe-share-expiry-${expiry}`,
        }))}
        testID="recipe-share-expiry"
        value={expiresIn}
        onChange={setExpiresIn}
      />
      {rows.length > 0 || isLoading ? (
        <SectionLabel className="mt-4">{t("earlierLinks")}</SectionLabel>
      ) : null}
      {isLoading ? (
        <ShareRowsSkeleton />
      ) : rows.length > 0 ? (
        <Card>
          {rows.map((share, index) => (
            <ShareRow
              key={share.id}
              first={index === 0}
              name={name}
              share={share}
              target={target}
            />
          ))}
        </Card>
      ) : null}
    </SheetScrollView>
  );
}

/** Two link rows' worth of placeholders, in the rows' own layout. */
function ShareRowsSkeleton() {
  return (
    <Card>
      {[0, 1].map((row) => (
        <View
          key={row}
          className="flex-row items-center gap-3 py-3 pr-3 pl-4"
          testID="recipe-share-skeleton"
        >
          <SliceHairline first={row === 0} />
          <View className="min-w-0 flex-1 gap-1.5">
            <Skeleton className="h-5 w-44 rounded-md" />
            <Skeleton className="h-4 w-40 rounded-md" />
          </View>
          <Skeleton className="size-10 rounded-full" />
        </View>
      ))}
    </Card>
  );
}

/** One target's Share Links (a recipe, cookbook or planned recipe, `name` its name) for the screen's
 * own sheet: the expiry and the earlier links with Create, then once made only the new link, with
 * Copy link (Copied after a tap) and Share in the header. */
export function useShareLinkSheet(
  target: ShareLinkTargetDto,
  name: string | null | undefined
): {
  actions: SheetActions;
  body: React.ReactNode;
} {
  const intl = useIntl();
  const toUrl = useServerUrl();
  const { createShare, isCreating } = useShareLinkMutations(target);
  const { shares } = useShareLinksQuery(target);
  const { copy, copied } = useCopyToClipboard();
  const [expiresIn, setExpiresIn] = useState<Expiry>("1day");
  const [made, setMade] = useState<MadeLink | null>(null);
  // The list's copy once read, so a revoke elsewhere shows.
  const share = made ? (shares.find((each) => each.id === made.id) ?? made) : null;

  if (made && share) {
    const shareAction: HeaderAction = {
      label: intl.formatMessage({ id: "recipes.actions.share" }),
      symbol: "square.and.arrow.up",
      onPress: () => shareUrl(made.url),
    };

    return {
      actions: {
        secondary: [shareAction],
        confirm: {
          label: intl.formatMessage({
            id: copied === null ? "recipes.sharePanel.copyLinkButton" : "common.status.copied",
          }),
          onPress: () =>
            copy(made.url, {
              message: "recipes.sharePanel.copySuccess",
              failed: "recipes.sharePanel.copyFailed",
            }),
        },
      },
      body: (
        <SheetScrollView>
          <ShareLinkCard share={share} url={made.url} />
        </SheetScrollView>
      ),
    };
  }

  return {
    actions: {
      confirm: {
        label: intl.formatMessage({ id: "common.actions.create" }),
        disabled: isCreating,
        onPress: () =>
          createShare(expiresIn).then(
            (created) => created && setMade({ ...created, url: toUrl(created.url) })
          ),
      },
    },
    body: (
      <ShareForm expiresIn={expiresIn} name={name} setExpiresIn={setExpiresIn} target={target} />
    ),
  };
}
