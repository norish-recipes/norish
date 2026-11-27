"use client";

import { useEffect, useRef, useState } from "react";
import Panel, { PanelPortal } from "@/components/Panel/Panel";
import ShareLinkStatusChip from "@/components/recipes/share-link-status-chip";
import { EmptyState } from "@/components/shared/empty-state";
import { LinkField, shareLinkAddress, ShareLinkField } from "@/components/shared/link-field";
import { Section } from "@/components/shared/section";
import { LinkIcon, PauseIcon, PlayIcon, TrashIcon } from "@heroicons/react/24/outline";
import { Button, Card, Label, ListBox, Select, Spinner } from "@heroui/react";
import { useTranslations } from "next-intl";

import type { CreateShareLinkInputDto, ShareLinkTargetDto } from "@norish/shared/contracts";
import {
  shareLinkActions,
  useShareLinkMutations,
  useShareLinksQuery,
} from "@norish/shared-react/recipes";

type Props = {
  target: ShareLinkTargetDto;
  /** The recipe's name (a planned recipe's too) or the cookbook's title. */
  name: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
};
const expiryOptions: Array<CreateShareLinkInputDto["expiresIn"]> = [
  "1day",
  "1week",
  "1month",
  "1year",
  "forever",
];

const PANEL_TITLES = {
  recipe: "title",
  cookbook: "cookbookTitle",
  plannedRecipe: "plannedRecipeTitle",
} as const;

function formatDate(date: Date | null) {
  if (!date) {
    return null;
  }

  return new Date(date).toLocaleString();
}

/** Make and manage the Share Links of one target (a recipe, cookbook or planned recipe): the new
 * link above, then the rest. */
export default function ShareLinkPanel({ target, name, open, onOpenChange }: Props) {
  const t = useTranslations("recipes.sharePanel");
  const { shares, isLoading: isLoadingShares } = useShareLinksQuery(target);
  const {
    createShare,
    forgetCreatedShare,
    isCreating,
    revokeShare,
    reactivateShare,
    deleteShare,
    isRevoking: isRevokingShare,
    isReactivating: isReactivatingShare,
    isDeleting: isDeletingShare,
  } = useShareLinkMutations(target);
  const [expiresIn, setExpiresIn] = useState<CreateShareLinkInputDto["expiresIn"]>("forever");
  const [created, setCreated] = useState<{ id: string; url: string } | null>(null);
  const openRef = useRef(open);

  useEffect(() => {
    openRef.current = open;
  });
  // The new link lives only while the panel is open; closing it, or an answer after, forgets it.
  const forgetLink = () => {
    setCreated(null);
    forgetCreatedShare();
  };
  const changeOpen = (next: boolean) => {
    if (!next) forgetLink();
    onOpenChange(next);
  };
  const create = async () => {
    const share = await createShare(expiresIn);

    if (share && !openRef.current) forgetLink();
    else if (share) setCreated({ id: share.id, url: shareLinkAddress(share.url) });
  };
  const shareRows = shares.slice().sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());

  return (
    <Panel open={open} title={t(PANEL_TITLES[target.kind])} onOpenChange={changeOpen}>
      <Panel.Body sections>
        <p className="text-muted text-sm">{t("description", { name })}</p>

        <Card className="bg-surface-secondary/40 border-border border">
          <Card.Content className="gap-3">
            {created ? (
              <LinkField data-testid="share-link-url" label={t("copyLink")} url={created.url} />
            ) : null}
            <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
              <ExpirySelect expiresIn={expiresIn} onSelectExpiry={setExpiresIn} />
              <Button onPress={create} variant="primary" isPending={isCreating}>
                {<LinkIcon className="h-4 w-4" />}
                {t("createLink")}
              </Button>
            </div>
          </Card.Content>
        </Card>

        <Section placement="panel" title={t("currentLinks")}>
          {isLoadingShares ? (
            <div className="flex flex-1 items-center justify-center py-6">
              <Spinner size="sm" />
            </div>
          ) : shareRows.length === 0 ? (
            <EmptyState icon={LinkIcon} title={t("empty")} variant="row" />
          ) : (
            <div className="flex flex-col gap-3">
              {shareRows.map((share) => (
                <Card key={share.id} className="bg-surface border-border border">
                  <Card.Content className="gap-3">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <ShareLinkStatusChip status={share.status} />
                        <div className="text-muted mt-2 space-y-1 text-xs">
                          <p>
                            {t("createdAt", {
                              value: formatDate(share.createdAt) ?? t("never"),
                            })}
                          </p>
                          <p>
                            {t("expiresAt", {
                              value: formatDate(share.expiresAt) ?? t("never"),
                            })}
                          </p>
                          {share.lastAccessedAt && (
                            <p>
                              {t("lastAccessedAt", {
                                value: formatDate(share.lastAccessedAt) ?? t("never"),
                              })}
                            </p>
                          )}
                        </div>
                      </div>
                      <div className="flex gap-1">
                        {share.status === "active" && (
                          <Button
                            isIconOnly
                            aria-label={t("revokeModal.confirm")}
                            size="sm"
                            onPress={() => revokeShare(share.id, share.version)}
                            variant="tertiary"
                            isPending={isRevokingShare}
                          >
                            <PauseIcon className="h-4 w-4" />
                          </Button>
                        )}
                        {shareLinkActions(share).includes("reactivate") && (
                          <Button
                            isIconOnly
                            aria-label={t("reactivateModal.confirm")}
                            size="sm"
                            onPress={() => reactivateShare(share.id, share.version)}
                            variant="tertiary"
                            isPending={isReactivatingShare}
                          >
                            <PlayIcon className="h-4 w-4" />
                          </Button>
                        )}
                        <Button
                          isIconOnly
                          aria-label={t("deleteModal.confirm")}
                          size="sm"
                          onPress={() => deleteShare(share.id, share.version)}
                          variant="danger-soft"
                          isPending={isDeletingShare}
                        >
                          <TrashIcon className="h-4 w-4" />
                        </Button>
                      </div>
                    </div>
                    {/* The link just made shows above; every other current link carries its own. */}
                    {share.status === "active" && share.hasLink && share.id !== created?.id ? (
                      <ShareLinkField
                        data-testid="share-link-current-url"
                        label={t("copyLink")}
                        shareId={share.id}
                      />
                    ) : null}
                  </Card.Content>
                </Card>
              ))}
            </div>
          )}
        </Section>
      </Panel.Body>
    </Panel>
  );
}

/**
 * Its own component so the portal container is read from inside the Panel — a
 * hook called in the Panel's parent sees no panel at all.
 */
function ExpirySelect({
  expiresIn,
  onSelectExpiry,
}: {
  expiresIn: CreateShareLinkInputDto["expiresIn"];
  onSelectExpiry: (value: CreateShareLinkInputDto["expiresIn"]) => void;
}) {
  const t = useTranslations("recipes.sharePanel");

  return (
    <Select
      className="flex-1"
      placeholder={t("expiryLabel")}
      value={expiresIn}
      onChange={(selected) => {
        if (typeof selected === "string") {
          onSelectExpiry(selected as CreateShareLinkInputDto["expiresIn"]);
        }
      }}
    >
      <Label>{t("expiryLabel")}</Label>
      <Select.Trigger className="min-h-10">
        <Select.Value />
        <Select.Indicator />
      </Select.Trigger>
      <PanelPortal>
        <Select.Popover>
          <ListBox>
            {expiryOptions.map((option) => {
              const label = t(`expiryOptions.${option}`);

              return (
                <ListBox.Item key={option} id={option} textValue={label}>
                  <Label>{label}</Label>
                  <ListBox.ItemIndicator />
                </ListBox.Item>
              );
            })}
          </ListBox>
        </Select.Popover>
      </PanelPortal>
    </Select>
  );
}
