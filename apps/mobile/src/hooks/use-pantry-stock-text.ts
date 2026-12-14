import { useIntl } from "react-intl";

import type { PantryExpiringDto } from "@norish/shared/contracts";
import type { ExpiryTone } from "@norish/shared/lib/pantry-stock-text";
import { useToday } from "@norish/shared-react/reader";
import { useUnitFormatter } from "@norish/shared-react/recipes";
import { ingredientDisplayName } from "@norish/shared/lib/ingredient-names";
import { createPantryStockText } from "@norish/shared/lib/pantry-stock-text";

/** An Expiry Date's colour, by what it says. */
export const EXPIRY_TONE_CLASS: Record<ExpiryTone, string> = {
  expired: "text-danger font-semibold",
  soon: "text-warning-ink font-semibold",
  none: "text-muted",
};

/** The words for what a food's entries hold, for this reader. */
export function usePantryStockText() {
  const intl = useIntl();
  const { formatAmountUnit } = useUnitFormatter(intl.locale);

  return createPantryStockText({
    locale: intl.locale,
    today: useToday(),
    say: (message, values) => intl.formatMessage({ id: `groceries.pantry.${message}` }, values),
    formatAmountUnit,
  });
}

/** Why a recipe ranks up ("Expires tomorrow: chicken") and its colour; null where it does not. */
export function useExpiringReason(entry: PantryExpiringDto | undefined) {
  const intl = useIntl();
  const { expiry } = usePantryStockText();

  if (!entry) return null;
  const { text, tone } = expiry(entry.expiryDate);
  const food = ingredientDisplayName(entry, intl.locale);

  return {
    text: intl.formatMessage({ id: "recipes.card.expiringFood" }, { expiry: text, food }),
    tone,
  };
}
