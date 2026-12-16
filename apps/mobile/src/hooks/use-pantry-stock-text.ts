import { useIntl } from "react-intl";

import type { PantryOfferWords } from "@norish/shared-react/ingredients";
import type { ExpiryTone } from "@norish/shared/lib/pantry-stock-text";
import { usePantryStockText as useSharedPantryStockText } from "@norish/shared-react/groceries";
import { useUnitFormatter } from "@norish/shared-react/recipes";

/** An Expiry Date's colour, by what it says. */
export const EXPIRY_TONE_CLASS: Record<ExpiryTone, string> = {
  expired: "text-danger font-semibold",
  soon: "text-warning-ink font-semibold",
  none: "text-muted",
};

/** The shared stock text in this app's messages, its amounts spaced as the grocery list's are. */
export function usePantryStockText() {
  const intl = useIntl();
  const { formatSpacedAmountUnit } = useUnitFormatter(intl.locale);

  return useSharedPantryStockText(
    intl.locale,
    (message, values) => intl.formatMessage({ id: `groceries.pantry.${message}` }, values),
    formatSpacedAmountUnit
  );
}

/** The words a food tile is written in: its messages, and a kept food's stock as its card says it. */
export function usePantryOfferWords(): PantryOfferWords {
  const intl = useIntl();
  const { card } = usePantryStockText();

  return {
    locale: intl.locale,
    say: (message, values) => intl.formatMessage({ id: `groceries.pantry.${message}` }, values),
    stock: (food) => card(food).stock,
  };
}
