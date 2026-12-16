import { useUnitFormatter } from "@/hooks/use-unit-formatter";
import { useLocale, useTranslations } from "next-intl";

import type { PantryOfferWords } from "@norish/shared-react/ingredients";
import type { ExpiryTone } from "@norish/shared/lib/pantry-stock-text";
import { usePantryStockText as useSharedPantryStockText } from "@norish/shared-react/groceries";

/** An Expiry Date's colour, by what it says. */
export const EXPIRY_TONE_CLASS: Record<ExpiryTone, string> = {
  expired: "text-danger-soft-foreground font-semibold",
  soon: "text-warning-ink font-semibold",
  none: "text-muted",
};

/** The shared stock text in this app's messages. */
export function usePantryStockText() {
  const say = useTranslations("groceries.pantry");
  const { formatAmountUnit } = useUnitFormatter();

  return useSharedPantryStockText(
    useLocale(),
    (message, values) => say(message, values),
    formatAmountUnit
  );
}

/** The words a food tile is written in: its messages, and a kept food's stock as its card says it. */
export function usePantryOfferWords(): PantryOfferWords {
  const say = useTranslations("groceries.pantry");
  const { card } = usePantryStockText();

  return {
    locale: useLocale(),
    say: (message, values) => say(message, values),
    stock: (food) => card(food).stock,
  };
}
