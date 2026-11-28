import { sql } from "drizzle-orm";
import { check, index, pgTable, timestamp, uuid } from "drizzle-orm/pg-core";

import { cookbooks } from "./cookbooks";
import { recipes } from "./recipes";
import { shareLinks } from "./share-links";

/**
 * A copy saved from a Share Link, or from a Household Share (no link), so saving it again opens it
 * instead of saving another. It goes with the link or the copy; the copy never depends on it.
 */
export const shareLinkCopies = pgTable(
  "share_link_copies",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    /** Null for a copy saved from a Household Share. */
    shareLinkId: uuid("share_link_id").references(() => shareLinks.id, { onDelete: "cascade" }),
    /** The recipe the link showed, for a recipe copy; a cookbook copy has none. */
    sourceRecipeId: uuid("source_recipe_id"),
    /** The cookbook copied, for a cookbook copy saved from a Household Share. */
    sourceCookbookId: uuid("source_cookbook_id"),
    recipeId: uuid("recipe_id").references(() => recipes.id, { onDelete: "cascade" }),
    cookbookId: uuid("cookbook_id").references(() => cookbooks.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("idx_share_link_copies_share_link_id").on(t.shareLinkId),
    index("idx_share_link_copies_recipe_id").on(t.recipeId),
    index("idx_share_link_copies_cookbook_id").on(t.cookbookId),
    index("idx_share_link_copies_source_recipe_id").on(t.sourceRecipeId),
    index("idx_share_link_copies_source_cookbook_id").on(t.sourceCookbookId),
    check("ck_share_link_copies_one_copy", sql`num_nonnulls(${t.recipeId}, ${t.cookbookId}) = 1`),
  ]
);
