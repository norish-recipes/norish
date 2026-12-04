import { sql } from "drizzle-orm";
import { check, index, pgTable, text, timestamp, unique, uuid } from "drizzle-orm/pg-core";

import { users } from "./auth";
import { cookbooks } from "./cookbooks";
import { plannedItems } from "./planned-items";
import { recipes } from "./recipes";
import { mutableRowColumns } from "./shared";

/** A Share Link: one target column per kind, exactly one of them set; a new kind adds a column
 * and joins the check. */
export const shareLinks = pgTable(
  "share_links",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    recipeId: uuid("recipe_id").references(() => recipes.id, { onDelete: "cascade" }),
    cookbookId: uuid("cookbook_id").references(() => cookbooks.id, { onDelete: "cascade" }),
    plannedItemId: uuid("planned_item_id").references(() => plannedItems.id, {
      onDelete: "cascade",
    }),
    tokenHash: text("token_hash").notNull(),
    tokenEnc: text("token_enc"),
    expiresAt: timestamp("expires_at", { withTimezone: true }),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    lastAccessedAt: timestamp("last_accessed_at", { withTimezone: true }),
    ...mutableRowColumns,
  },
  (t) => [
    index("idx_share_links_user_id").on(t.userId),
    index("idx_share_links_recipe_id").on(t.recipeId),
    index("idx_share_links_cookbook_id").on(t.cookbookId),
    index("idx_share_links_planned_item_id").on(t.plannedItemId),
    unique("uq_share_links_token_hash").on(t.tokenHash),
    check(
      "ck_share_links_one_target",
      sql`num_nonnulls(${t.recipeId}, ${t.cookbookId}, ${t.plannedItemId}) = 1`
    ),
  ]
);
