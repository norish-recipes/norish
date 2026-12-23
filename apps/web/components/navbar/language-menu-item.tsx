"use client";

import { LanguageSwitchContent } from "@/components/shared/language-switch";
import { useIsMobile } from "@/hooks/use-is-mobile";
import { useLanguageSwitch } from "@/hooks/use-language-switch";
import { Dropdown, Label } from "@heroui/react";
import { useTranslations } from "next-intl";

import { cssButtonPill } from "@norish/web/config/css-tokens";

/** The user menu's language row: opens the enabled languages, or is absent when there is one. */
export function LanguageMenuItem() {
  const t = useTranslations("common.language");
  const isMobile = useIsMobile();
  const { icon, label, isChanging, isLoadingConfig, currentLocale, enabledLocales, selectLocale } =
    useLanguageSwitch();

  if (!isLoadingConfig && enabledLocales.length <= 1) return null;

  return (
    <Dropdown.SubmenuTrigger>
      <Dropdown.Item className={`py-3 ${cssButtonPill}`} id="language" textValue={t("title")}>
        <LanguageSwitchContent icon={icon} isChanging={isChanging} label={label} />
        <Dropdown.SubmenuIndicator />
      </Dropdown.Item>
      {/* Beside the menu there is no room on a phone, so the list drops below the row. */}
      <Dropdown.Popover className="bg-overlay" placement={isMobile ? "bottom end" : "end top"}>
        <Dropdown.Menu
          disallowEmptySelection
          aria-label={t("title")}
          selectedKeys={[currentLocale]}
          selectionMode="single"
        >
          {enabledLocales.map(({ code, name }) => (
            <Dropdown.Item
              key={code}
              id={code}
              textValue={name}
              onAction={() => {
                if (code !== currentLocale) selectLocale(code);
              }}
            >
              <Dropdown.ItemIndicator />
              <Label>{name}</Label>
            </Dropdown.Item>
          ))}
        </Dropdown.Menu>
      </Dropdown.Popover>
    </Dropdown.SubmenuTrigger>
  );
}
