import { parseEditedGroceryLine } from "@norish/shared/lib/ingredient-line";

import { useUnitsQuery } from "../config";

/** The grocery's name as the server will store it. The Product Link is keyed by that name, so the
 * picker must ask about "oude kaas" and not "2 kg oude kaas". `line` is the one `raw` edits. */
export function useParsedGroceryName(
  raw: string,
  line?: { unit: string | null; name: string | null }
): string {
  const { units } = useUnitsQuery();
  const trimmed = raw.trim();

  if (!trimmed) return "";

  return parseEditedGroceryLine(trimmed, line, units)?.name ?? trimmed;
}
