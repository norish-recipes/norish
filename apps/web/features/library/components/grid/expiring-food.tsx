"use client";

import { EXPIRY_TONE_CLASS, usePantryStockText } from "@/hooks/use-pantry-stock-text";
import { ClockIcon } from "@heroicons/react/16/solid";
import { useTranslations } from "next-intl";

import type { PantryExpiringDto } from "@norish/shared/contracts";

/** Why a recipe ranks up, by the entry the server ranked it on: "Expires tomorrow: chicken". It
 * wraps, as the food's name comes last and a phone's card is narrow. */
export function ExpiringFood({ entry }: { entry: PantryExpiringDto }) {
  const t = useTranslations("recipes.card");
  const { text, tone } = usePantryStockText().expiring(entry, (parts) => t("expiringFood", parts));

  return (
    <p
      className={`mt-0.5 line-clamp-4 shrink-0 text-xs leading-3.5 break-words ${EXPIRY_TONE_CLASS[tone]}`}
      data-testid="expiring-food"
      title={text}
    >
      <ClockIcon aria-hidden className="me-1 inline size-3.5 align-text-top" />
      {text}
    </p>
  );
}
