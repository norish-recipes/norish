/**
 * Cookbook realtime catalogue.
 *
 * Cookbooks answer to the recipe permission policy (ADR-0027), so every
 * event is routed by `policy`. A cookbook's member count and derived cover
 * are read per reader, so an event carries the row alone (the schema strips
 * the rest) and each reader rereads its own view of the members.
 */

import { z } from "zod";

import { CookbookRowSchema } from "@norish/shared/contracts/zod/cookbook";

import { defineRealtimeCatalogue } from "./catalogue";

export const cookbooksRealtime = defineRealtimeCatalogue("cookbook", {
  created: { scope: "policy", payload: z.object({ cookbook: CookbookRowSchema }) },
  updated: { scope: "policy", payload: z.object({ cookbook: CookbookRowSchema }) },
  deleted: { scope: "policy", payload: z.object({ id: z.string() }) },
  /** Recipes were filed into, or taken out of, a cookbook. */
  membershipChanged: {
    scope: "policy",
    payload: z.object({
      cookbookId: z.string(),
      recipeIds: z.array(z.string()),
      isMember: z.boolean(),
    }),
  },
});

export type CookbooksRealtime = typeof cookbooksRealtime;
