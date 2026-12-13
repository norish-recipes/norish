import { pgTable, text, timestamp } from "drizzle-orm/pg-core";

export const siteIcons = pgTable("site_icons", {
  host: text("host").primaryKey(),
  file: text("file"),
  triedAt: timestamp("tried_at", { withTimezone: true }).notNull(),
});
