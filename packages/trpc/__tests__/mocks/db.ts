/**
 * Mock for @norish/db
 */
import { vi } from "vitest";
import { z } from "zod";

export const listGroceriesByHousehold = vi.fn();
export const createGroceries = vi.fn();
export const updateGroceries = vi.fn();
export const untickGroceries = vi.fn();
export const deleteGroceryByIds = vi.fn();
export const ownGroceryIds = vi.fn();
export const getGroceriesByIds = vi.fn(async (): Promise<unknown[]> => []);
export const getGroceryRecipeLine = vi.fn();
export const getRecipeInfoForGroceries = vi.fn();
export const lockGroceryList = vi.fn();
export const lockPlanAndGroceries = vi.fn();
export const holdMeals = vi.fn();
export const landMealAdds = vi.fn(async (): Promise<unknown> => ({
  followed: [],
  shareIds: [],
  put: [],
}));
/** Leaves nothing out; no test resets it. */
export const withoutAddedElsewhere = vi.fn(async (_tx: unknown, adds: unknown[]) => adds);
export const listAddedMeals = vi.fn();
export const undoMealAdd = vi.fn();
export const undoGroceryClear = vi.fn();
export const listMealShareNames = vi.fn(async (): Promise<unknown[]> => []);
export const assignGroceryToStore = vi.fn();
export const reorderGroceriesInStore = vi.fn();
export const markAllDoneInStore = vi.fn();
export const updateGrocery = vi.fn();

export const GroceryCreateSchema = {
  parse: vi.fn((v) => v),
  safeParse: vi.fn((v) => ({ success: true, data: v })),
};

export const GroceryUpdateBaseSchema = z.object({}).passthrough();

export const GroceryUpdateInputSchema = {
  parse: vi.fn((v) => v),
  safeParse: vi.fn((v) => ({ success: true, data: v })),
};

export const GroceryToggleSchema = {
  parse: vi.fn((v) => v),
  safeParse: vi.fn((v) => ({ success: true, data: v })),
};

export const GroceryDeleteSchema = {
  parse: vi.fn((v) => v),
  safeParse: vi.fn((v) => ({ success: true, data: v })),
};

export const GrocerySelectBaseSchema = z.object({}).passthrough();

export function resetDbMocks() {
  listGroceriesByHousehold.mockReset();
  createGroceries.mockReset();
  updateGroceries.mockReset();
  untickGroceries.mockReset();
  deleteGroceryByIds.mockReset();
  ownGroceryIds.mockReset();
  getGroceriesByIds.mockReset();
  getGroceryRecipeLine.mockReset().mockResolvedValue(null);
  getRecipeInfoForGroceries.mockReset();
  lockGroceryList.mockReset();
  lockPlanAndGroceries.mockReset();
  holdMeals.mockReset();
  landMealAdds.mockReset().mockResolvedValue({ followed: [], shareIds: [], put: [] });
  listMealShareNames.mockReset().mockResolvedValue([]);
  assignGroceryToStore.mockReset();
  reorderGroceriesInStore.mockReset();
  markAllDoneInStore.mockReset();
  updateGrocery.mockReset();
}
