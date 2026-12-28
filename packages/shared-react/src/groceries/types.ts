import type {
  GroceryDto,
  PantryBarcodeInput,
  PantryFoodSaveInput,
  PantryIngredientDto,
  PantrySuggestionDto,
  RecurringGroceryDto,
  StoreCreateDto,
  StoreDto,
  StoreSearchAddressResult,
  StoreUpdateInput,
} from "@norish/shared/contracts";
import type { RecurrencePattern } from "@norish/shared/contracts/recurrence";
import type { MealAdd, PlannedMealRef } from "@norish/shared/contracts/zod";
import type { LocaleNames } from "@norish/shared/lib/ingredient-names";
import type { FoundFood, PantryStock } from "@norish/shared/lib/pantry";

type RecipeInfo = {
  recipeId: string;
  recipeName: string;
};

type RecipeMap = Record<string, RecipeInfo>;

export type GroceriesData = {
  groceries: GroceryDto[];
  recurringGroceries: RecurringGroceryDto[];
  recipeMap: RecipeMap;
};

/** An add its Undo can take back: what the server answered for it, and the amount it put on each line. */
export type UndoableAdd = { added: MealAdd; amounts: ReadonlyMap<string, number> };

export type GroceriesQueryResult = {
  groceries: GroceryDto[];
  recurringGroceries: RecurringGroceryDto[];
  recipeMap: RecipeMap;
  error: unknown;
  isLoading: boolean;
  /** The query holds data, even after a failed refetch: an empty list is then really empty. */
  isRead: boolean;
  getRecipeNameForGrocery: (grocery: GroceryDto) => string | null;
};

export type GroceryCreateData = {
  name: string;
  amount?: number | null;
  unit?: string | null;
  isDone?: boolean;
  recipeIngredientId?: string | null;
  /** The line's food a chip left untouched is, read through the line by the server. */
  lineFoodId?: string | null;
  /** The Planned Meal it is for, at the servings `amount` is for: the line follows it. */
  plannedMeal?: PlannedMealRef;
};

export type GroceriesMutationsResult = {
  createGrocery: (raw: string, storeId?: string | null, purchaseAmount?: number | null) => void;
  /** Adds lines already read, together, as `createGrocery` adds one; true once added or Queued. */
  addGroceries: (
    lines: Array<
      Pick<GroceryDto, "name" | "amount" | "unit" | "storeId"> & { purchaseAmount?: number | null }
    >
  ) => Promise<boolean>;
  /** `afterPantry`: sent after the Pantry writes made before it, never ahead of one that waits.
   * Lines for a Planned Meal are sent after the plan writes made before them. */
  createGroceriesFromData: (
    groceries: GroceryCreateData[],
    options?: { afterPantry?: boolean }
  ) => Promise<string[]>;
  /** Adds lines for several Planned Meals, telling no one when it fails; what `undoMealAdd` takes
   * back off, or null when they are Queued. Where `servingsSaved` says false none is sent, and it
   * rejects with `SERVINGS_REFUSED`. */
  addForMeals: (
    lines: GroceryCreateData[],
    servingsSaved?: Promise<boolean>
  ) => Promise<UndoableAdd | null>;
  /** Shown at once; refused, the lines come back. */
  undoMealAdd: (add: UndoableAdd) => void;
  /** `groceryId` is the line `raw` edits, read against as the save reads it; none for a new one. */
  createRecurringGrocery: (
    raw: string,
    pattern: RecurrencePattern,
    storeId?: string | null,
    purchaseAmount?: number | null,
    groceryId?: string
  ) => void;
  toggleGroceries: (ids: string[], isDone: boolean) => void;
  toggleRecurringGrocery: (recurringGroceryId: string, groceryId: string, isDone: boolean) => void;
  updateGrocery: (
    id: string,
    raw: string,
    storeId?: string | null,
    purchaseAmount?: number | null
  ) => void;
  updateRecurringGrocery: (
    recurringGroceryId: string,
    groceryId: string,
    raw: string,
    pattern: RecurrencePattern | null,
    storeId?: string | null,
    purchaseAmount?: number | null
  ) => void;
  /** Deleting one grocery: the row is gone. */
  deleteGroceries: (ids: string[]) => void;
  /** Every bulk removal: the rows leave the list as Archived Groceries, and a toast offers Undo.
   * Without `ids`, the whole list. */
  clearGroceries: (ids?: string[]) => void;
  deleteRecurringGrocery: (recurringGroceryId: string) => void;
  assignGroceryToStore: (
    groceryId: string,
    storeId: string | null,
    savePreference?: boolean
  ) => void;
  reorderGroceriesInStore: (
    updates: { id: string; sortOrder: number; storeId?: string | null }[]
  ) => void;
  markAllDoneInStore: (storeId: string | null) => void;
  clearDoneInStore: (storeId: string | null) => void;
};

export type StoresData = StoreDto[];

export type StoresQueryResult = {
  stores: StoreDto[];
  error: unknown;
  isLoading: boolean;
  isRead: boolean;
};

export type StoreUpdateDraft = Omit<StoreUpdateInput, "version">;

export type StoresMutationsResult = {
  createStore: (data: StoreCreateDto) => Promise<string>;
  updateStore: (data: StoreUpdateDraft) => void;
  deleteStore: (storeId: string, deleteGroceries: boolean) => void;
  reorderStores: (storeIds: string[]) => void;
  checkSearchAddress: (
    storeId: string,
    term: string | null,
    searchAddress: string | null,
    website: string | null
  ) => Promise<StoreSearchAddressResult>;
  isCreating: boolean;
  isUpdating: boolean;
  isDeleting: boolean;
  isReordering: boolean;
};

export type PantryData = PantryIngredientDto[];

export type PantryQueryResult = {
  items: PantryIngredientDto[];
  error: unknown;
  isLoading: boolean;
  /** A read is on its way, as on a mount that rereads a copy nothing kept current. */
  isFetching: boolean;
  /**
   * The Pantry could not be read and no earlier answer is cached: nothing is
   * known, which an empty `items` alone would misreport as nothing at home.
   */
  isUnavailable: boolean;
  /** The query holds an answer, so an empty `items` is a Pantry with nothing in it. */
  isRead: boolean;
};

/** A food picked rather than typed: kept as picked, shown by its names until the server answers. */
export type PickedFood = {
  ingredientId: string;
  name: string;
  /** The recipe line it was picked off, which the server reads the food through (ADR-0042). */
  recipeIngredientId?: string;
  localeNames?: LocaleNames;
  ancestorIds?: string[];
};

/** A food to add: a typed name, or the Ingredient it was picked as. */
export type ToAddFood = string | PickedFood;

export type PantrySuggestionsResult = {
  suggestions: PantrySuggestionDto[];
};

export type PantryMutationsResult = {
  /** Adds a typed name (with `splitCommas` a list of foods, with `oneFood` one) or a picked food with its stock. Resolves
   * to the id of the entry it ended up in, or null once a toast, naming it `shownAs`, said it failed. */
  addPantryIngredient: (
    food: string | PickedFood,
    shownAs?: string,
    stock?: Partial<PantryStock>,
    options?: {
      splitCommas?: boolean;
      oneFood?: boolean;
      locale?: string;
      catalogue?: readonly FoundFood[];
      barcode?: PantryBarcodeInput;
    }
  ) => Promise<string | null>;
  /** Apply everything changed of one food at once. False where it was refused before it was sent,
   * as it changed elsewhere or can't be held, which the member is told. */
  savePantryFood: (save: PantryFoodSaveInput) => boolean;
  isAdding: boolean;
};
