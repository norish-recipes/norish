"use client";

import { SettingsCard } from "@/components/settings/settings-card";
import { BookOpenIcon } from "@heroicons/react/24/outline";
import { useTranslations } from "next-intl";

import CookbookImporter from "./cookbook-importer";

export default function CookbookImportCard() {
  const t = useTranslations("settings.user.cookbookImport");

  return (
    <SettingsCard description={t("description")} icon={BookOpenIcon} title={t("title")}>
      <CookbookImporter />
    </SettingsCard>
  );
}
