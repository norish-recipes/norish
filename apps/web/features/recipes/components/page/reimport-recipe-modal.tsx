"use client";

import { ActionButton } from "@/components/shared/action-button";
import ConfirmModal from "@/components/shared/confirm-modal";
import { ArrowPathIcon } from "@heroicons/react/16/solid";
import { useTranslations } from "next-intl";

type Props = {
  isOpen: boolean;
  url: string;
  onClose: () => void;
  onConfirm: () => void;
};

/** Asks before a Reimport, which writes over the recipe and any edits made to it. */
export function ReimportRecipeModal({ isOpen, url, onClose, onConfirm }: Props) {
  const t = useTranslations("recipes.reimport");

  return (
    <ConfirmModal
      confirm={
        <ActionButton
          action="apply"
          data-testid="reimport-recipe-confirm"
          icon={ArrowPathIcon}
          onPress={onConfirm}
        >
          {t("confirm")}
        </ActionButton>
      }
      data-testid="reimport-recipe-modal"
      isOpen={isOpen}
      title={t("title")}
      onOpenChange={(open) => (open ? undefined : onClose())}
    >
      <p>{t("message")}</p>
      <p className="text-muted truncate text-sm">{url}</p>
    </ConfirmModal>
  );
}
