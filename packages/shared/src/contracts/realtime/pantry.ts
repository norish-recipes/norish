/**
 * Pantry realtime catalogue. A Pantry is the household's, so every event is
 * household-scoped. All are merged by id and version on arrival, so the actor's own
 * echo and a replay off the Resume Buffer are no-ops.
 */

import { z } from "zod";

import { PantryIngredientSelectSchema } from "@norish/shared/contracts/zod/pantry";

import { defineRealtimeCatalogue } from "./catalogue";

/** An entry as it is now, with the ids gone in the same write: one event, so no screen is ever
 * without the food. One announced before 0.29 names none. */
const EntryPayload = z.object({
  item: PantryIngredientSelectSchema,
  removedIds: z.array(z.string()).optional(),
});

export const pantryRealtime = defineRealtimeCatalogue("pantry", {
  /** An entry new to the Pantry, a restock's too; merged by id and version. */
  added: { scope: "household", payload: EntryPayload },
  /** An entry changed: added to, edited or run out; merged by id and version. */
  updated: { scope: "household", payload: EntryPayload },
  /** An entry gone in a write that changed no other; filtered by id. */
  removed: { scope: "household", payload: z.object({ itemId: z.string() }) },
});

export type PantryRealtime = typeof pantryRealtime;
