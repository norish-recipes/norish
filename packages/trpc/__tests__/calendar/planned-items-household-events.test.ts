// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

import { plannedItemsProcedures } from "@norish/trpc/routers/calendar/planned-items";
import { createCalendarItem } from "@norish/trpc/routers/calendar/planned-items-helpers";

import {
  createPlannedItem,
  createPlannedItemFrom,
  getPlannedItemWithRecipeById,
  listPlannedItemsByHouseholdAndDateRange,
} from "../mocks/planned-items";
import { calendar } from "../mocks/realtime/calendar";
import { everyRecipeIn } from "../mocks/recipes-repository";
import { createMockAuthedContext, createMockHousehold, createMockUser } from "./test-utils";

vi.mock("@norish/db/repositories/planned-items", () => import("../mocks/planned-items"));
vi.mock("@norish/auth/permissions", () => import("../mocks/permissions"));
vi.mock("@norish/db", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@norish/db")>()),
  getRecipeHouseholdIds: (await import("../mocks/recipes-repository")).getRecipeHouseholdIds,
}));
vi.mock("@norish/shared-server/realtime/calendar", () => import("../mocks/realtime/calendar"));
vi.mock("@norish/shared-server/logger", () => ({
  trpcLogger: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() },
  createLogger: () => ({ debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() }),
}));

// Every recipe a test plans is the household's own, which the policy always lets it view.
beforeEach(() => everyRecipeIn("test-household-id"));

function createPlannedItemRow(overrides: Record<string, unknown> = {}) {
  return {
    id: crypto.randomUUID(),
    userId: "test-user-id",
    date: "2026-05-22",
    slot: "Breakfast",
    sortOrder: 0,
    itemType: "recipe",
    recipeId: "11111111-1111-4111-8111-111111111111",
    title: null,
    version: 1,
    createdAt: new Date(),
    updatedAt: new Date(),
    recipeName: "Omelette",
    recipeImage: "/recipes/omelette.jpg",
    servings: 2,
    calories: 320,
    ...overrides,
  };
}

describe("calendar planned items household events", () => {
  const ctx = createMockAuthedContext(createMockUser(), createMockHousehold());
  const createCaller = () =>
    plannedItemsProcedures.createCaller({
      ...ctx,
      operationId: null,
    } as Parameters<typeof plannedItemsProcedures.createCaller>[0]);

  it("lists planned items for all household users in the requested range", async () => {
    const item = createPlannedItemRow({ userId: "household-member-id" });

    listPlannedItemsByHouseholdAndDateRange.mockResolvedValue([item]);

    const caller = createCaller();
    const result = await caller.listItems({
      startISO: "2026-05-22",
      endISO: "2026-05-22",
    });

    expect(listPlannedItemsByHouseholdAndDateRange).toHaveBeenCalledWith(
      ctx.householdId,
      "2026-05-22",
      "2026-05-22"
    );
    expect(result).toEqual([item]);
  });

  it("emits created planned items to the household with recipe metadata", async () => {
    const item = createPlannedItemRow({ userId: ctx.user.id });

    createPlannedItem.mockResolvedValue(item);
    getPlannedItemWithRecipeById.mockResolvedValue(item);

    const caller = createCaller();
    const result = await caller.createItem({
      date: "2026-05-22",
      slot: "Breakfast",
      itemType: "recipe",
      recipeId: "11111111-1111-4111-8111-111111111111",
    });

    // The actor gets the item back beside its id, the same payload the
    // household hears, so its own caches converge without the echo.
    expect(result).toEqual({
      id: item.id,
      item: expect.objectContaining({
        id: item.id,
        userId: ctx.user.id,
        recipeName: "Omelette",
        recipeImage: "/recipes/omelette.jpg",
      }),
    });
    expect(createPlannedItem).toHaveBeenCalledWith({
      householdId: ctx.householdId,
      userId: ctx.user.id,
      date: "2026-05-22",
      slot: "Breakfast",
      itemType: "recipe",
      recipeId: "11111111-1111-4111-8111-111111111111",
      title: null,
    });
    expect(calendar.publish).toHaveBeenCalledWith(
      "itemCreated",
      {
        item: expect.objectContaining({
          id: item.id,
          userId: ctx.user.id,
          recipeName: "Omelette",
          recipeImage: "/recipes/omelette.jpg",
          servings: 2,
          calories: 320,
        }),
      },
      { householdId: ctx.householdId }
    );
  });

  it("announces an entry added from a shared planned item once, and never a second add", async () => {
    const item = createPlannedItemRow({ userId: ctx.user.id });
    const sourceId = crypto.randomUUID();
    const input = {
      date: "2026-05-22",
      slot: "Breakfast" as const,
      itemType: "recipe" as const,
      recipeId: "11111111-1111-4111-8111-111111111111",
    };

    getPlannedItemWithRecipeById.mockResolvedValue(item);
    createPlannedItemFrom.mockResolvedValueOnce({ item, created: true });
    createPlannedItemFrom.mockResolvedValueOnce({ item, created: false });
    calendar.publish.mockClear();

    await expect(createCalendarItem(ctx, input, sourceId)).resolves.toMatchObject({ id: item.id });
    const announced = calendar.publish.mock.calls.length;

    await expect(createCalendarItem(ctx, input, sourceId)).resolves.toMatchObject({ id: item.id });

    expect(createPlannedItemFrom).toHaveBeenCalledWith(
      expect.objectContaining({ householdId: ctx.householdId, sourcePlannedItemId: sourceId })
    );
    expect(createPlannedItem).not.toHaveBeenCalled();
    expect(calendar.publish).toHaveBeenCalledTimes(announced);
    expect(calendar.publish).toHaveBeenCalledWith(
      "itemCreated",
      { item: expect.objectContaining({ id: item.id }) },
      { householdId: ctx.householdId }
    );
  });
});
