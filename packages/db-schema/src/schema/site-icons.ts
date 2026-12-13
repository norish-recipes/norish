import { boolean, pgTable, text, timestamp } from "drizzle-orm/pg-core";

export const siteIcons = pgTable("site_icons", {
  host: text("host").primaryKey(),
  file: text("file"),
  confirmedMissing: boolean("confirmed_missing").notNull().default(false),
  triedAt: timestamp("tried_at", { withTimezone: true }).notNull(),
});
