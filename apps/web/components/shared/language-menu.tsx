"use client";

import { Dropdown, Label } from "@heroui/react";
import { useTranslations } from "next-intl";

import type { Locale } from "@norish/i18n/config";

type LanguageMenuProps = {
  enabledLocales: { code: Locale; name: string }[];
  locale: Locale;
  onChange: (locale: Locale) => void;
};

/** The enabled languages with the current one checked, for inside a dropdown's popover. */
export function LanguageMenu({ enabledLocales, locale, onChange }: LanguageMenuProps) {
  const t = useTranslations("common.language");

  return (
    <Dropdown.Menu
      disallowEmptySelection
      aria-label={t("title")}
      selectedKeys={[locale]}
      selectionMode="single"
    >
      {enabledLocales.map(({ code, name }) => (
        <Dropdown.Item
          key={code}
          id={code}
          textValue={name}
          onAction={() => {
            if (code !== locale) onChange(code);
          }}
        >
          <Dropdown.ItemIndicator />
          <Label>{name}</Label>
        </Dropdown.Item>
      ))}
    </Dropdown.Menu>
  );
}
