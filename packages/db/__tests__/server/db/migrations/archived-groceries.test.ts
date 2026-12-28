// @vitest-environment node
/** Migration 0102 on a database at 0101: Archived Groceries get their own table, and the list
 * keeps its groceries as they were. */
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { archivedGroceries, groceries, households, users } from "@norish/db/schema";

import {
  createTestDatabase,
  generateTestDbName,
  teardownTestDatabase,
} from "../../../helpers/db-setup";

const MIGRATIONS_FOLDER = resolve(
  dirname(fileURLToPath(import.meta.url)),
  "../../../../src/migrations"
);
const MIGRATION_TAG = "0102_archived_groceries";

describe("migration 0102 adds Archived Groceries", () => {
  const testDbName = generateTestDbName("test_archived_groceries_migration");
  let pool: pg.Pool;
  const householdId = randomUUID();
  const groceryId = randomUUID();

  async function applyMigration(tag: string): Promise<void> {
    const migration = await readFile(resolve(MIGRATIONS_FOLDER, `${tag}.sql`), "utf8");

    for (const statement of migration.split("--> statement-breakpoint")) {
      if (statement.trim() !== "") await pool.query(statement);
    }
  }

  beforeAll(async () => {
    pool = new pg.Pool({ connectionString: await createTestDatabase(testDbName) });
    const { entries } = JSON.parse(
      await readFile(resolve(MIGRATIONS_FOLDER, "meta/_journal.json"), "utf8")
    ) as { entries: { tag: string }[] };
    const tags = entries.map((entry) => entry.tag);

    for (const tag of tags.slice(0, tags.indexOf(MIGRATION_TAG))) await applyMigration(tag);
    const db = drizzle(pool);

    await db.insert(users).values({ id: "cook", name: "Cook", email: "cook@example.com" });
    await db.insert(households).values({ id: householdId, name: "Home", adminUserId: "cook" });
    await db.insert(groceries).values({ id: groceryId, householdId, name: "Milk" });
    // The later ones too: the table is written below with the columns it has today.
    for (const tag of tags.slice(tags.indexOf(MIGRATION_TAG))) await applyMigration(tag);
  }, 120_000);

  afterAll(async () => {
    await pool?.end();
    await teardownTestDatabase(testDbName);
  });

  it("keeps the list and remembers groceries per household until the household goes", async () => {
    const db = drizzle(pool);
    const now = new Date();

    expect((await db.select().from(groceries)).map((row) => row.id)).toEqual([groceryId]);
    await db
      .insert(archivedGroceries)
      .values({ householdId, name: "Bread", createdAt: now, updatedAt: now });
    expect((await db.select().from(archivedGroceries)).map((row) => row.name)).toEqual(["Bread"]);

    await db.delete(households).where(eq(households.id, householdId));

    expect(await db.select().from(archivedGroceries)).toEqual([]);
  });
});
