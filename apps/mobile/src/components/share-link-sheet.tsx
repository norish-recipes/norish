import type { SheetActions } from "@/components/modal-header";
import React, { useState } from "react";
import { Text, View } from "react-native";
import { Card, CardRow } from "@/components/card";
import { ChoiceMenu } from "@/components/choice-menu";
import { CopyField } from "@/components/copy-field";
import { EmptyCard } from "@/components/empty-card";
import { Ionicons } from "@/components/icon";
import { Pill } from "@/components/pill";
import { PillButton } from "@/components/pill-button";
import { SectionLabel } from "@/components/section-label";
import { SheetScrollView } from "@/components/sheet";
import { SliceHairline } from "@/components/slice-row";
import { useTokenColor } from "@/hooks/use-token-color";
import { useServerUrl } from "@/lib/network/server-url";
import { shareSubtitle } from "@/lib/share-subtitle";
import { Skeleton } from "heroui-native";
import { useIntl } from "react-intl";

import type { CreateShareLinkInputDto, ShareLinkTargetDto } from "@norish/shared/contracts";
import { useConnectivity } from "@norish/shared-react/offline/react";
import {
  shareLinkActions,
  useShareLinkMutations,
  useShareLinksQuery,
  useShareLinkUrl,
} from "@norish/shared-react/recipes";

type Expiry = NonNullable<CreateShareLinkInputDto["expiresIn"]>;

const EXPIRIES: Expiry[] = ["1day", "1week", "1month", "1year", "forever"];
const STATUS_TONE = { active: "active", expired: "expired", revoked: "warning" } as const;

/** The link made this visit, whose URL the create answered. */
type MadeLink = { id: string; url: string };

type ShareT = (id: string, values?: Record<string, string | number>) => string;

const useShareT = (): ShareT => {
  const intl = useIntl();

  return (id, values) => intl.formatMessage({ id: `recipes.sharePanel.${id}` }, values);
};

/** One link: its URL while current (read back from the server, or as this visit made it), its
 * status, when it ends, and what it can do. */
function ShareRow({
  target,
  share,
  made,
  first,
}: {
  target: ShareLinkTargetDto;
  share: ReturnType<typeof useShareLinksQuery>["shares"][number];
  made: string | null;
  first: boolean;
}) {
  const intl = useIntl();
  const toUrl = useServerUrl();
  const current = share.status === "active" && share.hasLink;
  const { isOffline } = useConnectivity();
  // Never persisted and only the server knows it, so offline the row has no link and asks for none.
  const stored = useShareLinkUrl(share.id, current && !made && !isOffline);
  const url = current ? (made ?? (stored ? toUrl(stored) : null)) : null;
  const { revokeShare, reactivateShare, deleteShare } = useShareLinkMutations(target);
  const t = useShareT();
  const date = (value: Date) => intl.formatDate(value, { month: "short", day: "numeric" });

  return (
    <View className="gap-2.5 px-4 py-3" testID={`recipe-share-${share.id}`}>
      <SliceHairline first={first} />
      <View className="flex-row items-center gap-2">
        <View className="min-w-0 flex-1 gap-0.5">
          <Text className="text-foreground text-base font-medium" numberOfLines={1}>
            {t("linkCreated", { date: date(share.createdAt) })}
          </Text>
          <Text className="text-muted text-[13px]" numberOfLines={1}>
            {shareSubtitle(share, t, date)}
          </Text>
        </View>
        <Pill size="tag" tone={STATUS_TONE[share.status]}>
          {t(`status.${share.status}`)}
        </Pill>
      </View>
      {url ? (
        <CopyField
          link
          copied="recipes.sharePanel.copySuccess"
          failed="recipes.sharePanel.copyFailed"
          label={t("copyLink")}
          testID="recipe-share-url"
          value={url}
        />
      ) : null}
      <View className="flex-row flex-wrap gap-2">
        {share.status === "active" ? (
          <PillButton
            icon="pause-outline"
            label={t("revokeModal.confirm")}
            onPress={() => revokeShare(share.id, share.version)}
          />
        ) : null}
        {shareLinkActions(share).includes("reactivate") ? (
          <PillButton
            icon="refresh"
            label={t("reactivateModal.confirm")}
            onPress={() => reactivateShare(share.id, share.version)}
          />
        ) : null}
        {share.status === "active" ? null : (
          <PillButton
            icon="trash-outline"
            label={t("deleteModal.confirm")}
            tone="danger"
            onPress={() => deleteShare(share.id, share.version)}
          />
        )}
      </View>
    </View>
  );
}

/** Public links for the target: pick when one expires, then manage the links made so far. */
function ShareBody({
  target,
  expiresIn,
  setExpiresIn,
  latest,
}: {
  target: ShareLinkTargetDto;
  expiresIn: Expiry;
  setExpiresIn: (expiry: Expiry) => void;
  latest: MadeLink | null;
}) {
  const { shares, isLoading } = useShareLinksQuery(target);
  const t = useShareT();
  const muted = useTokenColor("muted");
  const rows = shares.slice().sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());

  return (
    <SheetScrollView contentClassName="gap-4">
      <Card>
        <ChoiceMenu
          label={t("expiresAfter")}
          optionLabel={(expiry) => t(`expiryOptions.${expiry}`)}
          options={EXPIRIES}
          testID="recipe-share-expiry"
          value={expiresIn}
          onChange={setExpiresIn}
        >
          <CardRow first label={t("expiresAfter")} value={t(`expiryOptions.${expiresIn}`)}>
            <Ionicons color={muted} name="chevron-expand" size={16} />
          </CardRow>
        </ChoiceMenu>
      </Card>

      {rows.length > 0 || isLoading ? <SectionLabel>{t("currentLinks")}</SectionLabel> : null}
      {isLoading ? (
        <ShareRowsSkeleton />
      ) : rows.length === 0 ? (
        <EmptyCard
          icon="link-outline"
          placement="sheet"
          testID="share-link-sheet-empty"
          title={t("empty")}
        />
      ) : (
        <Card>
          {rows.map((share, index) => (
            <ShareRow
              key={share.id}
              first={index === 0}
              target={target}
              share={share}
              made={latest?.id === share.id ? latest.url : null}
            />
          ))}
        </Card>
      )}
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
          <Skeleton className="size-11 rounded-full" />
        </View>
      ))}
    </Card>
  );
}

/** One target's Share Links (a recipe, cookbook or planned recipe) for the screen's own sheet:
 * Create as its confirm action, the expiry and the links as its content. */
export function useShareLinkSheet(target: ShareLinkTargetDto): {
  actions: SheetActions;
  body: React.ReactNode;
} {
  const intl = useIntl();
  const toUrl = useServerUrl();
  const { createShare, isCreating } = useShareLinkMutations(target);
  const [expiresIn, setExpiresIn] = useState<Expiry>("forever");
  const [latest, setLatest] = useState<MadeLink | null>(null);

  return {
    actions: {
      confirm: {
        label: intl.formatMessage({ id: "common.actions.create" }),
        disabled: isCreating,
        onPress: () =>
          createShare(expiresIn).then(
            (share) => share && setLatest({ id: share.id, url: toUrl(share.url) })
          ),
      },
    },
    body: (
      <ShareBody
        expiresIn={expiresIn}
        latest={latest}
        setExpiresIn={setExpiresIn}
        target={target}
      />
    ),
  };
}
