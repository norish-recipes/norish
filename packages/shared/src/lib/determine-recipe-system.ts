import type { MeasurementSystem } from "@norish/shared/contracts";

import { libraryUnitId } from "./ingredient-line";
import { foldUnitWord } from "./unit-localization";
import { METRIC_UNITS, resolveUnit } from "./units";

/** The US units by id; with `METRIC_UNITS`, the units that say a recipe's system. */
const US_UNITS: ReadonlySet<string> = new Set([
  "cup",
  "pint",
  "quart",
  "gallon",
  "ounce",
  "fluid_ounce",
  "fluid ounce",
  "pound",
  "stick",
]);

function systemOfId(id: string | null | undefined): MeasurementSystem | null {
  if (!id) return null;
  if ((METRIC_UNITS as ReadonlySet<string>).has(id)) return "metric";

  return US_UNITS.has(id) ? "us" : null;
}

/**
 * The system a stored unit votes for: its id, or for a word the units map doesn't know, the id
 * the unit table or the parser gives it ("cl", "qt"). Null for a neutral unit or none.
 */
function systemOfUnit(unit: string | null | undefined): MeasurementSystem | null {
  if (!unit) return null;

  const system =
    systemOfId(unit) ?? systemOfId(resolveUnit(unit)?.id) ?? systemOfId(libraryUnitId(unit));

  if (system) return system;

  const word = foldUnitWord(unit);

  if (/(?:gram|liter)s?$/.test(word)) return "metric";
  if (/(?:ounce|pound)s?$/.test(word)) return "us";

  return null;
}

export function inferSystemUsed(
  lines: readonly { unit?: string | null }[],
  opts?: {
    defaultSystem?: MeasurementSystem;
    tieBreaker?: MeasurementSystem;
    requireThreshold?: number; // e.g. 0.6 means at least 60% must agree
  }
): MeasurementSystem {
  const defaultSystem = opts?.defaultSystem ?? "metric";
  const tieBreaker = opts?.tieBreaker ?? defaultSystem;
  const threshold = opts?.requireThreshold ?? 0.55;

  const counts = { us: 0, metric: 0 };

  for (const line of lines) {
    const hint = systemOfUnit(line.unit);

    if (hint) counts[hint]++;
  }

  const total = counts.us + counts.metric;

  if (total === 0) return defaultSystem;

  const maxKey: MeasurementSystem = counts.us >= counts.metric ? "us" : "metric";

  return counts[maxKey] / total >= threshold ? maxKey : tieBreaker;
}
