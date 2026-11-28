"use client";

import type { EntryRights, SharingHousehold } from "../reader/permission-selectors";
import type { CalendarEntry } from "./plan-entries";
import { usePermissions, useRights } from "../reader/use-permissions";
import { useRecipeQuery } from "../recipes/use-recipe-query";
import { usePlanSwitch } from "./plan-switch";

/** An entry's chip: the household an own entry is joined with ("You and the Smiths"), or, with
 * both plans layered, the household whose shared plan it is on. */
export type EntryMark = { kind: "joined" | "shared"; household: SharingHousehold };

/** What the Reader may do with one entry as the calendar shows it. */
export type PlannedEntryRights = EntryRights & {
  /** What a tap opens: an own entry's editor, a shared plan's recipe read-only, or nothing. */
  opens: "entry" | "recipe" | null;
  mark: EntryMark | null;
  /** Layered, a shared plan's entry is ringed in its household's colour. */
  ringed: boolean;
};

/** The calendar's one rights answer, for the plan shown and for each entry on it, from the
 * server's permissions; until they are read, nothing. `canChange` also says whether it drags. */
export function usePlanRights(): {
  isLoading: boolean;
  /** Add to, or drop an own entry onto, a day of the plan shown: only one holding the own plan. */
  canAdd: boolean;
  ofEntry: (entry: CalendarEntry) => PlannedEntryRights;
} {
  const rights = useRights();
  const { plan, showsOwn } = usePlanSwitch();
  const known = usePermissions((permissions) => permissions.householdId !== null);
  const layered = plan === "all";

  return {
    isLoading: rights.isLoading,
    canAdd: known && showsOwn,
    ofEntry: (entry) => {
      const entryRights = rights.ofEntry(entry);
      const { canChange, sharedFrom } = entryRights;
      const joined = entry.joinedWith
        ? rights.ofEntry({ householdId: entry.joinedWith }).sharedFrom
        : null;
      const ringed = layered && sharedFrom !== null;
      const opensRecipe = sharedFrom !== null && entry.itemType === "recipe" && !!entry.recipeId;

      return {
        ...entryRights,
        opens: canChange ? "entry" : opensRecipe ? "recipe" : null,
        mark: joined
          ? { kind: "joined", household: joined }
          : ringed
            ? { kind: "shared", household: sharedFrom }
            : null,
        ringed,
      };
    },
  };
}

/** Whether the Reader may use an entry's recipe (share it by link, plan it again), not only view
 * it; no until the recipe is read. Moving or removing an own entry needs none of it. */
export function usePlannedRecipeUse(recipeId: string | null): boolean {
  const { recipe } = useRecipeQuery(recipeId);
  const rights = useRights();

  return recipe !== null && rights.of(recipe).canUse;
}
