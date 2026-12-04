import type { MeasurementSystem } from "@norish/shared/contracts";

import { libraryUnitId } from "./ingredient-line";

/** The units that say which system a recipe is written in, by unit id; every other unit is neutral. */
const UNIT_SYSTEMS = new Map<string, MeasurementSystem>(
  Object.entries({
    gram: "metric",
    kilogram: "metric",
    milligram: "metric",
    milliliter: "metric",
    centiliter: "metric",
    deciliter: "metric",
    liter: "metric",
    cup: "us",
    pint: "us",
    quart: "us",
    gallon: "us",
    ounce: "us",
    fluid_ounce: "us",
    "fluid ounce": "us",
    pound: "us",
    stick: "us",
  } satisfies Record<string, MeasurementSystem>)
);

/**
 * The system a stored unit votes for: its id, or for a word the units map doesn't know, the
 * parser's own id for it ("qt"). Null for a neutral unit or none.
 */
export function systemOfUnit(unit: string | null | undefined): MeasurementSystem | null {
  if (!unit) return null;

  const system = UNIT_SYSTEMS.get(unit) ?? UNIT_SYSTEMS.get(libraryUnitId(unit) ?? "");

  if (system) return system;

  const word = unit.toLowerCase().replace(/\./g, "").trim();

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
