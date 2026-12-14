import type { PantryStockMessage } from "@norish/shared/lib/pantry-stock-text";
import { createPantryStockText } from "@norish/shared/lib/pantry-stock-text";

import { useToday } from "../reader/use-today";

/** The words for what a food's entries hold, on the reader's day. `say` writes a message under
 * `groceries.pantry`; `formatAmountUnit` is the one the app's grocery list writes amounts with. */
export function usePantryStockText(
  locale: string,
  say: (message: PantryStockMessage, values?: Record<string, string | number>) => string,
  formatAmountUnit: (amount: number | null, unit: string | null) => string
) {
  return createPantryStockText({ locale, today: useToday(), say, formatAmountUnit });
}
