import { sql } from "drizzle-orm";
import { check, index, pgTable, timestamp, uuid } from "drizzle-orm/pg-core";

import { cookbooks } from "./cookbooks";
import { recipes } from "./recipes";
import { shareLinks } from "./share-links";

/** A household's copy of a source recipe or cookbook, however it was saved, so saving it again
 * opens it instead; it goes with the copy, and outlives the link it was saved through. */
export const savedCopies = pgTable(
  "saved_copies",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    /** The Share Link it was saved through; null for a Household Share, or once the link is gone. */
    shareLinkId: uuid("share_link_id").references(() => shareLinks.id, { onDelete: "set null" }),
    /** The recipe copied, for a recipe copy. */
    sourceRecipeId: uuid("source_recipe_id"),
    /** The cookbook copied, for a cookbook copy. */
    sourceCookbookId: uuid("source_cookbook_id"),
    recipeId: uuid("recipe_id").references(() => recipes.id, { onDelete: "cascade" }),
    cookbookId: uuid("cookbook_id").references(() => cookbooks.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("idx_saved_copies_share_link_id").on(t.shareLinkId),
    index("idx_saved_copies_recipe_id").on(t.recipeId),
    index("idx_saved_copies_cookbook_id").on(t.cookbookId),
    index("idx_saved_copies_source_recipe_id").on(t.sourceRecipeId),
    index("idx_saved_copies_source_cookbook_id").on(t.sourceCookbookId),
    check("ck_saved_copies_one_copy", sql`num_nonnulls(${t.recipeId}, ${t.cookbookId}) = 1`),
  ]
);
