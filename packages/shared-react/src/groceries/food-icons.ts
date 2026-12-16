import type { SpellingRules } from "@norish/shared/lib/spelling-keys";
import { sameFoodKeys } from "@norish/shared/lib/spelling-keys";

import type { ToAddFood } from "./types";

/** The Ingredient whose icon each food shows: its own, else a `known` food's it names by `sameFood`'s
 * keys, an exact name first. For the eye only: the row keeps its name. */
export function foodIcons(known: readonly ToAddFood[], rules: SpellingRules) {
  const byKey = new Map<string, string>();
  const picked = known.filter((food) => typeof food !== "string");
  const keys = picked.map((food) =>
    [food.name, ...Object.values(food.localeNames ?? {})].map((name) => sameFoodKeys(name, rules))
  );

  // Each name's own key first, then its other readings.
  for (const exact of [true, false])
    keys.forEach((names, at) => {
      for (const [own, ...others] of names)
        for (const key of exact ? [own] : others)
          if (key !== undefined && !byKey.has(key)) byKey.set(key, picked[at]!.ingredientId);
    });

  return (food: ToAddFood): string | null => {
    if (typeof food !== "string") return food.ingredientId;
    const key = sameFoodKeys(food, rules).find((one) => byKey.has(one));

    return key === undefined ? null : byKey.get(key)!;
  };
}
