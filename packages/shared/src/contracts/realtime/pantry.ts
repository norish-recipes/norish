/**
 * Pantry realtime catalogue. A Pantry is the household's, so every event is
 * household-scoped. All are merged by id and version on arrival, so the actor's own
 * echo and a replay off the Resume Buffer are no-ops.
 */

import { z } from "zod";

import { PantryIngredientSelectSchema } from "@norish/shared/contracts/zod/pantry";

import { defineRealtimeCatalogue } from "./catalogue";

export const pantryRealtime = defineRealtimeCatalogue("pantry", {
  /** An entry new to the Pantry, a restock's too; merged by id and version. */
  added: { scope: "household", payload: z.object({ item: PantryIngredientSelectSchema }) },
  /** An entry changed: added to, edited or run out; merged by id and version. */
  updated: { scope: "household", payload: z.object({ item: PantryIngredientSelectSchema }) },
  /** An entry gone from the Pantry; filtered by id. */
  removed: { scope: "household", payload: z.object({ itemId: z.string() }) },
});

export type PantryRealtime = typeof pantryRealtime;
