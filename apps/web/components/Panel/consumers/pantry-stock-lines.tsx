"use client";

import { useExpiryText } from "@/hooks/use-expiry-text";
import { useUnitFormatter } from "@/hooks/use-unit-formatter";
import { useLocale, useTranslations } from "next-intl";

import type { PantryIngredientDto } from "@norish/shared/contracts";

/** Under a line in the Pantry: the amount and date of each entry, where one says either. */
export function PantryStockLines({ entries }: { entries: readonly PantryIngredientDto[] }) {
  const t = useTranslations("groceries.pantry");
  const locale = useLocale();
  const { formatAmountUnit } = useUnitFormatter();
  const expiryText = useExpiryText();

  if (entries.every((entry) => entry.amount === null && entry.expiryDate === null)) return null;

  return (
    <span className="text-muted flex w-full flex-col text-sm" data-testid="pantry-stock">
      {entries.map((entry) => {
        const amount = formatAmountUnit(entry.amount, entry.unit);
        const expiry = entry.expiryDate ? expiryText(entry.expiryDate) : null;
        // Mid-line, so it starts small: "6 · expires tomorrow".
        const text = expiry?.text ?? t("noDate");
        const date = amount ? text.charAt(0).toLocaleLowerCase(locale) + text.slice(1) : text;

        return (
          <span key={entry.id}>
            {amount ? `${amount} · ` : null}
            <span className={expiry?.className}>{date}</span>
          </span>
        );
      })}
    </span>
  );
}
