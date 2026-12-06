import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  index,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

import { households } from "./households";
import { mutableRowColumns } from "./shared";

/** A Household Share (ADR-0045): one household opening its recipes and/or meal plan to another.
 * The receiving household is empty until its admin accepts the invite. */
export const householdShares = pgTable(
  "household_shares",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    sharingHouseholdId: uuid("sharing_household_id")
      .notNull()
      .references(() => households.id, { onDelete: "cascade" }),
    receivingHouseholdId: uuid("receiving_household_id").references(() => households.id, {
      onDelete: "cascade",
    }),
    recipes: boolean("recipes").notNull(),
    mealPlan: boolean("meal_plan").notNull(),
    // A Share Link's expiry policy, counted from acceptance.
    expiryPolicy: text("expiry_policy").notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }),
    inviteTokenHash: text("invite_token_hash").notNull(),
    inviteExpiresAt: timestamp("invite_expires_at", { withTimezone: true }).notNull(),
    acceptedAt: timestamp("accepted_at", { withTimezone: true }),
    endedAt: timestamp("ended_at", { withTimezone: true }),
    ...mutableRowColumns,
  },
  (t) => [
    uniqueIndex("uq_household_shares_invite_token_hash").on(t.inviteTokenHash),
    // One share in each direction between two households until it is ended.
    uniqueIndex("uq_household_shares_pair")
      .on(t.sharingHouseholdId, t.receivingHouseholdId)
      .where(sql`${t.endedAt} IS NULL`),
    index("idx_household_shares_receiving")
      .on(t.receivingHouseholdId)
      .where(sql`${t.endedAt} IS NULL`),
    check("ck_household_shares_shares_something", sql`${t.recipes} OR ${t.mealPlan}`),
    check(
      "ck_household_shares_other_household",
      sql`${t.receivingHouseholdId} IS DISTINCT FROM ${t.sharingHouseholdId}`
    ),
  ]
);
