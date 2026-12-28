import { defineConfig } from "drizzle-kit";

import { SERVER_CONFIG } from "@norish/config/env-config-server";

// Skip validation for secrets that drizzle-kit doesn't need
process.env.SKIP_ENV_VALIDATION = "1";

if (!SERVER_CONFIG.DATABASE_URL) throw new Error("DATABASE_URL is not defined");

// drizzle-kit push diffs the schema straight onto the target database,
// bypassing the migration journal the server applies at boot. The supported
// path is db:generate plus the boot migrations, so make push a deliberate
// act: refuse it in production, and elsewhere require the operator to name
// the target database through DB_PUSH_CONFIRM.
const command = process.argv[2];
if (command === "push") {
  const target = new URL(SERVER_CONFIG.DATABASE_URL);
  const database = target.pathname.replace(/^\//, "");

  if (process.env.NODE_ENV === "production") {
    throw new Error(
      "drizzle-kit push is refused when NODE_ENV=production: it bypasses the migration journal the server applies at boot. Use pnpm db:generate and let the server migrate."
    );
  }

  if (process.env.DB_PUSH_CONFIRM !== database) {
    throw new Error(
      `drizzle-kit push writes the schema straight onto ${target.host}/${database}, bypassing the migration journal the server applies at boot. Re-run with DB_PUSH_CONFIRM=${database} to confirm that target, or use pnpm db:generate instead.`
    );
  }
}

export default defineConfig({
  schema: "./src/schema/**/*.ts",
  out: "./src/migrations",
  dialect: "postgresql",
  dbCredentials: {
    url: SERVER_CONFIG.DATABASE_URL,
  },
});
