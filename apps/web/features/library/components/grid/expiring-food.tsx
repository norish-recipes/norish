"use client";

import { useExpiryText } from "@/hooks/use-expiry-text";
import { ClockIcon } from "@heroicons/react/16/solid";
import { useLocale, useTranslations } from "next-intl";

import { usePantryQuery } from "@norish/shared-react/groceries";
import { useToday } from "@norish/shared-react/reader";
import { ingredientDisplayName } from "@norish/shared/lib/ingredient-names";
import { expiringEntryFor } from "@norish/shared/lib/pantry";

/** Why a recipe ranks up: "Expires tomorrow: chicken", from the Pantry as this device has it. */
export function ExpiringFood({ ingredientId }: { ingredientId: string }) {
  const t = useTranslations("recipes.card");
  const locale = useLocale();
  const today = useToday();
  const { items } = usePantryQuery();
  const expiryText = useExpiryText();
  const entry = expiringEntryFor(today, items, ingredientId);

  if (!entry?.expiryDate) return null;
  const expiry = expiryText(entry.expiryDate);

  return (
    <p
      className={`mt-0.5 flex shrink-0 items-center gap-1 text-xs sm:mt-1 sm:text-sm ${expiry.className}`}
      data-testid="expiring-food"
    >
      <ClockIcon aria-hidden className="size-3.5 shrink-0" />
      <span className="truncate">
        {t("expiringFood", { expiry: expiry.text, food: ingredientDisplayName(entry, locale) })}
      </span>
    </p>
  );
}
