// @vitest-environment node
/**
 * The Pantry's procedures. The repository and the resolver are mocked; what is pinned here is
 * who may add and remove, when nothing is written, and what the household
 * hears about it.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

import { dateInTimeZone } from "@norish/shared/lib/reader-today";

import { pantryProcedures } from "../../src/routers/pantry/pantry";
import {
  createMockAuthedContext,
  createMockCallerContext,
  createMockHousehold,
  createMockUser,
} from "../calendar/test-utils";
import { pantry } from "../mocks/realtime/pantry";

const { addToPantry, addPickedToPantry } = vi.hoisted(() => ({
  addToPantry: vi.fn(),
  addPickedToPantry: vi.fn(),
}));
const pantryRepository = vi.hoisted(() => ({
  deletePantryIngredient: vi.fn(),
  ownPantryIngredientExists: vi.fn(),
  listPantryIngredientsByHousehold: vi.fn(),
  listPantrySuggestions: vi.fn(),
}));

vi.mock("@norish/db/repositories/pantry", () => pantryRepository);
// Resolving the typed name is the resolver's; what is pinned here is the procedure.
vi.mock("@norish/shared-server/ingredients/pantry", () => ({ addToPantry, addPickedToPantry }));
vi.mock("@norish/auth/permissions", () => import("../mocks/permissions"));
vi.mock("@norish/shared-server/realtime/pantry", () => import("../mocks/realtime/pantry"));
vi.mock("@norish/shared-server/logger", () => ({
  trpcLogger: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() },
  createLogger: () => ({ debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() }),
}));

const OLIVE = "11111111-1111-4111-8111-111111111111";
const EXISTING = "22222222-2222-4222-8222-222222222222";
const ONION = "33333333-3333-4333-8333-333333333333";

describe("the Pantry", () => {
  const ctx = createMockAuthedContext(createMockUser(), createMockHousehold());
  const caller = pantryProcedures.createCaller(createMockCallerContext(ctx));

  beforeEach(() => {
    addToPantry.mockImplementation(async (id: string, input: { userId: string; name: string }) => [
      {
        item: {
          id,
          userId: input.userId,
          name: input.name.trim(),
          version: 1,
        },
        created: true,
      },
    ]);
    pantryRepository.ownPantryIngredientExists.mockResolvedValue(true);
    pantryRepository.deletePantryIngredient.mockResolvedValue(true);
  });

  it("reads the whole household's Pantry", async () => {
    pantryRepository.listPantryIngredientsByHousehold.mockResolvedValue([{ id: OLIVE }]);

    await expect(caller.list()).resolves.toEqual([{ id: OLIVE }]);
    expect(pantryRepository.listPantryIngredientsByHousehold).toHaveBeenCalledWith(ctx.householdId);
  });

  it("adds a name under the client's id and tells the household", async () => {
    await expect(caller.add({ id: OLIVE, name: "Olive Oil" })).resolves.toBe(OLIVE);

    expect(addToPantry).toHaveBeenCalledWith(OLIVE, {
      userId: ctx.user.id,
      householdId: ctx.householdId,
      name: "Olive Oil",
      today: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
    });
    expect(pantry.publish).toHaveBeenCalledWith(
      "added",
      { item: expect.objectContaining({ id: OLIVE, name: "Olive Oil" }) },
      { householdId: ctx.householdId }
    );
  });

  it("mints an id when the client sent none", async () => {
    const id = await caller.add({ name: "Salt" });

    expect(id).toMatch(/^[0-9a-f-]{36}$/);
    expect(addToPantry).toHaveBeenCalledWith(id, expect.anything());
  });

  it("answers with the item the household already has, announcing nothing", async () => {
    addToPantry.mockResolvedValue([{ item: { id: EXISTING }, created: false }]);

    await expect(caller.add({ id: OLIVE, name: " olive  OIL! " })).resolves.toBe(EXISTING);
    expect(pantry.publish).not.toHaveBeenCalled();
  });

  it("tells the household of each food a typed name put in, answering with the first", async () => {
    addToPantry.mockResolvedValue([
      { item: { id: EXISTING, name: "zout" }, created: false },
      { item: { id: ONION, name: "peper" }, created: true },
    ]);

    await expect(caller.add({ id: OLIVE, name: "zout en peper" })).resolves.toBe(EXISTING);
    expect(pantry.publish).toHaveBeenCalledTimes(1);
    expect(pantry.publish).toHaveBeenCalledWith(
      "added",
      { item: expect.objectContaining({ id: ONION, name: "peper" }) },
      { householdId: ctx.householdId }
    );
  });

  it("adds a picked food as picked, never resolving a name, and tells the household", async () => {
    addPickedToPantry.mockResolvedValue([
      { item: { id: OLIVE, ingredientId: ONION, name: "onion" }, created: true },
    ]);

    await expect(caller.add({ id: OLIVE, ingredientId: ONION })).resolves.toBe(OLIVE);

    expect(addToPantry).not.toHaveBeenCalled();
    expect(addPickedToPantry).toHaveBeenCalledWith(OLIVE, {
      userId: ctx.user.id,
      householdId: ctx.householdId,
      ingredientId: ONION,
      today: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
    });
    expect(pantry.publish).toHaveBeenCalledWith(
      "added",
      { item: expect.objectContaining({ id: OLIVE, ingredientId: ONION }) },
      { householdId: ctx.householdId }
    );
  });

  it("answers a picked food the household already keeps with its id, announcing nothing", async () => {
    addPickedToPantry.mockResolvedValue([{ item: { id: EXISTING }, created: false }]);

    await expect(caller.add({ id: OLIVE, ingredientId: ONION })).resolves.toBe(EXISTING);
    expect(pantry.publish).not.toHaveBeenCalled();
  });

  it("refuses a picked food that is gone", async () => {
    addPickedToPantry.mockResolvedValue([]);

    await expect(caller.add({ id: OLIVE, ingredientId: ONION })).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
    expect(pantry.publish).not.toHaveBeenCalled();
  });

  it("asks for the foods the household's own recipes use", async () => {
    pantryRepository.listPantrySuggestions.mockResolvedValue([{ ingredientId: ONION }]);

    await expect(caller.suggestions()).resolves.toEqual([{ ingredientId: ONION }]);
    expect(pantryRepository.listPantrySuggestions).toHaveBeenCalledWith(ctx.householdId);
  });

  it("refuses a typed name that names no food", async () => {
    addToPantry.mockResolvedValue([]);

    await expect(caller.add({ id: OLIVE, name: "200g" })).rejects.toMatchObject({
      code: "BAD_REQUEST",
    });
    expect(pantry.publish).not.toHaveBeenCalled();
  });

  it("refuses a name that folds to nothing", async () => {
    await expect(caller.add({ name: "!?" })).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect(addToPantry).not.toHaveBeenCalled();
  });

  it("passes the reader's date from their time zone when adding to the Pantry", async () => {
    vi.useFakeTimers();
    try {
      const now = new Date("2026-10-16T22:30:00Z");

      vi.setSystemTime(now);
      const zonedCaller = pantryProcedures.createCaller(
        createMockCallerContext({ ...ctx, readerTimeZone: "Europe/Amsterdam" })
      );

      await zonedCaller.add({ id: OLIVE, name: "Olive Oil" });
      expect(addToPantry).toHaveBeenCalledWith(OLIVE, {
        userId: ctx.user.id,
        householdId: ctx.householdId,
        name: "Olive Oil",
        today: dateInTimeZone(now, "Europe/Amsterdam"),
      });
    } finally {
      vi.useRealTimers();
    }
  });

  it("removes an item and tells the household which", async () => {
    await expect(caller.remove({ id: OLIVE })).resolves.toBe(OLIVE);

    expect(pantryRepository.deletePantryIngredient).toHaveBeenCalledWith(OLIVE, ctx.householdId);
    expect(pantry.publish).toHaveBeenCalledWith(
      "removed",
      { itemId: OLIVE },
      { householdId: ctx.householdId }
    );
  });

  it("announces nothing for an item already gone", async () => {
    pantryRepository.deletePantryIngredient.mockResolvedValue(false);

    await caller.remove({ id: OLIVE });
    expect(pantry.publish).not.toHaveBeenCalled();
  });

  it("refuses to remove an item that does not exist", async () => {
    pantryRepository.ownPantryIngredientExists.mockResolvedValue(false);
    await expect(caller.remove({ id: OLIVE })).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect(pantryRepository.deletePantryIngredient).not.toHaveBeenCalled();
    expect(pantry.publish).not.toHaveBeenCalled();
  });
});
