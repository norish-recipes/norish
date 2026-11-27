"use client";

import {
  ArrowTopRightOnSquareIcon,
  ClipboardDocumentIcon,
  LinkIcon,
  ShareIcon,
} from "@heroicons/react/16/solid";
import { buttonVariants, InputGroup, TextField, toast } from "@heroui/react";
import { useTranslations } from "next-intl";

import { IconActionButton } from "./action-button";

const QUIET = "text-muted hover:text-foreground bg-transparent";

/** A link to hand on: one read-only field with copy, share (where the browser can) and, for a
 * page anyone may open, open, as quiet buttons inside it. */
export function LinkField({
  url,
  label,
  openable = false,
  "data-testid": testId,
}: {
  url: string;
  label: string;
  openable?: boolean;
  "data-testid"?: string;
}) {
  const t = useTranslations("recipes.sharePanel");
  const tActions = useTranslations("recipes.actions");
  // Drawn only once a link exists, after a press, so no server render compares it.
  const canShare = typeof navigator !== "undefined" && typeof navigator.share === "function";
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      toast(t("copySuccess"), { variant: "success" });
    } catch {
      toast(t("copyFailed"), { variant: "danger" });
    }
  };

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
            onPress={copy}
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
