import type {
  GroceryDto,
  PantryFoodSaveInput,
  PantryIngredientDto,
  RecurringGroceryDto,
} from "@norish/shared/contracts";
import type { PantryEntryEdit } from "@norish/shared/lib/pantry";

import type { GroceriesData } from "../types";

/** Rows a test makes are told apart by a counter. */
let made = 0;

export function createMockGrocery(overrides: Partial<GroceryDto> = {}): GroceryDto {
  made += 1;

  return {
    id: `grocery-${made}`,
    version: 1,
    name: "Test Grocery",
    amount: 1,
    unit: "piece",
    isDone: false,
    recipeIngredientId: null,
    recurringGroceryId: null,
    storeId: null,
    sortOrder: 0,
    ...overrides,
  };
}

export function createMockPantryIngredient(
  overrides: Partial<PantryIngredientDto> = {}
): PantryIngredientDto {
  return {
    id: "p-food",
    userId: "u1",
    ingredientId: "i-food",
    name: "food",
    amount: null,
    unit: null,
    expiryDate: null,
    runOut: false,
    version: 1,
    ancestorIds: [],
    localeNames: {},
    ...overrides,
  };
}

type Seen = Pick<PantryIngredientDto, "id" | "version">;

/** Saves of one food as its panel sends them, of entries at the version they are given at. */
export const savesOf = {
  edit: ({ id, version }: Seen, edit: PantryEntryEdit): PantryFoodSaveInput => ({
    id,
    entries: [{ id, version, edit }],
  }),
  useUp: ({ id, version }: Seen): PantryFoodSaveInput => ({
    id,
    entries: [{ id, version, used: true }],
  }),
  remove: (...entries: PantryIngredientDto[]): PantryFoodSaveInput => ({
    id: entries[0]!.id,
    entries: entries.map(({ id, version }) => ({ id, version })),
    remove: true,
    tentative: entries.some((entry) => entry.userId === ""),
  }),
};

export function createMockRecurringGrocery(
  overrides: Partial<RecurringGroceryDto> = {}
): RecurringGroceryDto {
  made += 1;

  return {
    id: `recurring-${made}`,
    version: 1,
    name: "Test Recurring",
    amount: 1,
    unit: "piece",
    recurrenceRule: "week",
    recurrenceInterval: 1,
    recurrenceWeekday: null,
    nextPlannedFor: "2025-01-15",
    lastCheckedDate: null,
    ...overrides,
  };
}

export function createMockGroceriesData(
  groceries: GroceryDto[] = [],
  recurringGroceries: RecurringGroceryDto[] = []
): GroceriesData {
  return { groceries, recurringGroceries, recipeMap: {} };
}
