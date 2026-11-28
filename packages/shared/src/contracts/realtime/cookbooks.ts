/** Cookbook realtime catalogue: routed by `policy` (ADR-0027). Members are read per reader, so an
 * event carries the row alone (the schema strips the rest) and each reader rereads its view. */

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
