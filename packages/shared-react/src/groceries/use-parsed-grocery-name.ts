import { parseGroceryLine } from "@norish/shared/lib/ingredient-line";

import { useUnitsQuery } from "../config";
import { useSavedLocale } from "../reader/use-profile";

/** The grocery's name as the server will store it. The Product Link is keyed by that name, so the
 * picker must ask about "oude kaas" and not "2 kg oude kaas". */
export function useParsedGroceryName(raw: string): string {
  const { units } = useUnitsQuery();
  const language = useSavedLocale();
  const trimmed = raw.trim();

  if (!trimmed) return "";

  return parseGroceryLine(trimmed, units, language)?.name ?? trimmed;
}
