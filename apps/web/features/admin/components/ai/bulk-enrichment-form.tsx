"use client";

import { useState } from "react";
import { SettingRow } from "@/components/settings/setting-row";
import { ActionButton } from "@/components/shared/action-button";
import { SparklesIcon } from "@heroicons/react/16/solid";
import { useTranslations } from "next-intl";

import { useEnrichAllRecipesMutation } from "@norish/shared-react/admin";

import BulkEnrichmentConfirmationModal from "./bulk-enrichment-confirmation-modal";

export default function BulkEnrichmentForm() {
  const t = useTranslations("settings.admin.aiProcessing.bulkEnrichment");
  const [isConfirmOpen, setIsConfirmOpen] = useState(false);
  // Deliberately not remembered between openings: overwriting the library is a
  // choice to make each time, not a setting that lies in wait.
  const [replaceExisting, setReplaceExisting] = useState(false);
  const { enrichAll, started, isPending } = useEnrichAllRecipesMutation();
  const openConfirm = () => {
    setReplaceExisting(false);
    setIsConfirmOpen(true);
  };
  const handleConfirm = () => {
    setIsConfirmOpen(false);
    enrichAll(replaceExisting);
  };

  return (
    <>
      <SettingRow description={t("description")} title={t("title")}>
        <div className="flex flex-wrap items-center justify-end gap-x-4 gap-y-2">
          {started && <span className="text-success text-sm">{t("started")}</span>}
          <ActionButton
            action="apply"
            icon={SparklesIcon}
            isPending={isPending}
            variant="tertiary"
            onPress={openConfirm}
          >
            {t("button")}
          </ActionButton>
        </div>
      </SettingRow>
      <BulkEnrichmentConfirmationModal
        isOpen={isConfirmOpen}
        replaceExisting={replaceExisting}
        onClose={() => setIsConfirmOpen(false)}
        onConfirm={handleConfirm}
        onReplaceExistingChange={setReplaceExisting}
      />
    </>
  );
}
