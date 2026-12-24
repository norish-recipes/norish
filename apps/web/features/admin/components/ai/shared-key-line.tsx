"use client";

import { LinkIcon } from "@heroicons/react/24/outline";
import { Button, Label } from "@heroui/react";
import { useTranslations } from "next-intl";

/** In place of a key field: this connection runs on the AI provider's key, until asked otherwise. */
export function SharedKeyLine({
  label,
  provider,
  onUseAnother,
}: {
  label: string;
  provider: string;
  onUseAnother?: () => void;
}) {
  const t = useTranslations("settings.admin.aiProcessing");

  return (
    <div className="flex flex-col gap-1">
      <Label>{label}</Label>
      <div className="flex flex-wrap items-center gap-3">
        <LinkIcon aria-hidden className="text-success size-5 shrink-0" />
        <span className="min-w-0 flex-1 basis-56 text-base">{t("sharedKey", { provider })}</span>
        {onUseAnother && (
          <Button size="sm" variant="tertiary" onPress={onUseAnother}>
            {t("useAnotherKey")}
          </Button>
        )}
      </div>
    </div>
  );
}
