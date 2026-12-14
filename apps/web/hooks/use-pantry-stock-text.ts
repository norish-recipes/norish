import { useUnitFormatter } from "@/hooks/use-unit-formatter";
import { useLocale, useTranslations } from "next-intl";

import type { ExpiryTone } from "@norish/shared/lib/pantry-stock-text";
import { useToday } from "@norish/shared-react/reader";
import { createPantryStockText } from "@norish/shared/lib/pantry-stock-text";

/** An Expiry Date's colour, by what it says. */
export const EXPIRY_TONE_CLASS: Record<ExpiryTone, string> = {
  expired: "text-danger-soft-foreground font-semibold",
  soon: "text-warning-ink font-semibold",
  none: "text-muted",
};

/** The words for what a food's entries hold, for this reader. */
export function usePantryStockText() {
  const say = useTranslations("groceries.pantry");
  const { formatAmountUnit } = useUnitFormatter();

  return createPantryStockText({
    locale: useLocale(),
    today: useToday(),
    say: (message, values) => say(message, values),
    formatAmountUnit,
  });
}
