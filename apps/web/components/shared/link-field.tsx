"use client";

import {
  ArrowTopRightOnSquareIcon,
  ClipboardDocumentIcon,
  LinkIcon,
  ShareIcon,
} from "@heroicons/react/16/solid";
import { buttonVariants, InputGroup, TextField, toast } from "@heroui/react";
import { useTranslations } from "next-intl";

import { useShareLinkUrl } from "@norish/shared-react/recipes";
import { addBasePath } from "@norish/shared/lib/base-path";

import { IconActionButton } from "./action-button";

const QUIET = "text-muted hover:text-foreground bg-transparent";

/** A Share Link's path as the address a reader opens. */
export function shareLinkAddress(path: string): string {
  return new URL(addBasePath(path), window.location.origin).toString();
}

/** Copies a link, toasting whether it went. */
export function useCopyLink() {
  const t = useTranslations("recipes.sharePanel");

  return async (url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      toast(t("copySuccess"), { variant: "success" });
    } catch {
      toast(t("copyFailed"), { variant: "danger" });
    }
  };
}

/** A link to hand on: one read-only field with copy, share (where the browser can) and, unless
 * it is an invite, open, as quiet buttons inside it. */
export function LinkField({
  url,
  label,
  openable = true,
  "data-testid": testId,
}: {
  url: string;
  label: string;
  openable?: boolean;
  "data-testid"?: string;
}) {
  const t = useTranslations("recipes.sharePanel");
  const tActions = useTranslations("recipes.actions");
  const copy = useCopyLink();
  // Drawn only once a link is in the browser, so no server render compares it.
  const canShare = typeof navigator !== "undefined" && typeof navigator.share === "function";

  return (
    <TextField isReadOnly aria-label={label} value={url}>
      <InputGroup variant="secondary">
        <InputGroup.Prefix className="ps-3">
          <LinkIcon aria-hidden className="text-muted size-4" />
        </InputGroup.Prefix>
        <InputGroup.Input data-testid={testId} />
        <InputGroup.Suffix className="gap-0.5 pe-1">
          <IconActionButton
            action="duplicate"
            className={QUIET}
            icon={ClipboardDocumentIcon}
            label={t("copyLink")}
            size="sm"
            variant="ghost"
            onPress={() => void copy(url)}
          />
          {canShare ? (
            <IconActionButton
              action="duplicate"
              className={QUIET}
              icon={ShareIcon}
              label={tActions("share")}
              size="sm"
              variant="ghost"
              onPress={() => void navigator.share({ url }).catch(() => {})}
            />
          ) : null}
          {openable ? (
            <a
              aria-label={t("openLink")}
              className={buttonVariants({
                isIconOnly: true,
                size: "sm",
                variant: "ghost",
                className: QUIET,
              })}
              href={url}
              rel="noopener noreferrer"
              target="_blank"
            >
              <ArrowTopRightOnSquareIcon className="size-4" />
            </a>
          ) : null}
        </InputGroup.Suffix>
      </InputGroup>
    </TextField>
  );
}

/** A current Share Link's field, its link read from the server; nothing while it has none. */
export function ShareLinkField({
  shareId,
  label,
  "data-testid": testId,
}: {
  shareId: string;
  label: string;
  "data-testid"?: string;
}) {
  const path = useShareLinkUrl(shareId);

  return path ? (
    <LinkField data-testid={testId} label={label} url={shareLinkAddress(path)} />
  ) : null;
}
