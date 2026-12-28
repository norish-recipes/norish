/**
 * Cookbook (EPUB / PDF) import realtime catalogue.
 * Progress and completion events go to the user who started the import;
 * created recipes and cookbooks are announced by their own catalogues.
 */

import { z } from "zod";

import type { CookbookImportProgressPayload } from "@norish/shared/contracts";

import { defineRealtimeCatalogue } from "./catalogue";

export const cookbookImportRealtime = defineRealtimeCatalogue("cookbook-import", {
  // z.custom: CookbookImportProgressPayload carries structured item errors without a zod schema.
  progress: { scope: "user", payload: z.custom<CookbookImportProgressPayload>() },
});

export type CookbookImportRealtime = typeof cookbookImportRealtime;
