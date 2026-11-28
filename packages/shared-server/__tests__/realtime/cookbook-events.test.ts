/** A cookbook event is one payload for every household that hears it, so it carries the cookbook
 * row and nothing read for the actor: with shares A→B→C, C never reads A's recipe through B's. */
import superjson from "superjson";
import { describe, expect, it, vi } from "vitest";

import type { CookbookSummaryDTO } from "@norish/shared/contracts";
import type { RealtimeEventEnvelope } from "@norish/shared/contracts/realtime/envelope";

const valkey = vi.hoisted(() => {
  const client = {
    publish: vi.fn(async () => 1),
    realtimePublish: undefined as undefined | ReturnType<typeof vi.fn>,
    defineCommand: vi.fn((name: string) => {
      if (name === "realtimePublish") client.realtimePublish = vi.fn(async () => "1700000000000-0");
    }),
  };

  return client;
});

vi.mock("@norish/config/env-config-server", () => ({ SERVER_CONFIG: { NODE_ENV: "test" } }));
vi.mock("@norish/shared-server/logger", () => ({
  createLogger: () => ({ warn: vi.fn(), error: vi.fn(), info: vi.fn(), debug: vi.fn() }),
}));
vi.mock("@norish/shared-server/valkey/client", () => ({ getPublisherClient: async () => valkey }));

const { cookbooks } = await import("@norish/shared-server/realtime/cookbooks");

// B's cookbook, as B's member who updated it reads it: it holds a recipe A shares with B.
const asReadByB: CookbookSummaryDTO = {
  id: "0f3c3f1e-8a51-4d5c-9f0e-2b1a3c4d5e6f",
  userId: "b-member",
  householdId: "household-b",
  title: "Weeknights",
  createdAt: new Date("2026-11-01T00:00:00Z"),
  updatedAt: new Date("2026-11-02T00:00:00Z"),
  version: 2,
  image: null,
  memberCount: 1,
  coverImages: ["/recipes/a-recipe/cover.webp"],
  memberTitles: ["A's stew"],
  memberTags: ["beef"],
  totalMinutes: 90,
  minServings: 4,
};

describe("cookbook events across Household Shares", () => {
  it.each(["created", "updated"] as const)(
    "hands C, which B shares with, B's %s cookbook without A's recipe in it",
    async (event) => {
      await cookbooks.publish(
        event,
        { cookbook: asReadByB },
        { viewPolicy: "household", householdId: "household-b", sharedWith: ["household-c"] }
      );

      const toC = (valkey.realtimePublish?.mock.calls ?? []).find(
        (call) => call[1] === `norish:cookbook:household:household-c:${event}`
      );
      const { payload } = superjson.parse<RealtimeEventEnvelope>(toC?.[2] as string);

      expect(payload).toEqual({
        cookbook: {
          id: asReadByB.id,
          userId: "b-member",
          householdId: "household-b",
          title: "Weeknights",
          createdAt: asReadByB.createdAt,
          updatedAt: asReadByB.updatedAt,
          version: 2,
          image: null,
        },
      });
    }
  );
});
