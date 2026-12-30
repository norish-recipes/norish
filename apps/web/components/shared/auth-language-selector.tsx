"use client";

import { LanguageMenu } from "@/components/shared/language-menu";
import { useLocaleCookie } from "@/hooks/use-locale-cookie";
import { GlobeAltIcon } from "@heroicons/react/16/solid";
import { Button, Dropdown, Skeleton } from "@heroui/react";
import { useTranslations } from "next-intl";

/**
 * Language selector for auth pages (login/signup)
 *
 * Uses cookie-based locale storage since user is not authenticated.
 * Fetches enabled locales from the public API.
 */
export function AuthLanguageSelector() {
  const t = useTranslations("common.language");
  const { locale, changeLocale, isChanging, isLoadingConfig, enabledLocales } = useLocaleCookie();

  // Show skeleton while loading config
  if (isLoadingConfig) {
    return <Skeleton className="h-8 w-8 rounded-full" />;
  }

  // Don't render if only one locale is enabled (no choice to make)
  if (enabledLocales.length <= 1) {
    return null;
  }
  return (
    <Dropdown>
      <Button
        isIconOnly
        aria-label={t("title")}
        isPending={isChanging}
        size="sm"
        variant="tertiary"
      >
        <GlobeAltIcon className="size-5" />
      </Button>
      <Dropdown.Popover className="bg-overlay" placement="bottom">
        <LanguageMenu enabledLocales={enabledLocales} locale={locale} onChange={changeLocale} />
      </Dropdown.Popover>
    </Dropdown>
  );
}
