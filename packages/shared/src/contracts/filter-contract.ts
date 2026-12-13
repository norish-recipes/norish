import {
  DEFAULT_LIBRARY_TYPE_FILTER,
  DEFAULT_SEARCH_FIELDS,
  FilterMode,
  LIBRARY_TYPE_FILTERS,
  LibraryTypeFilter,
  RecipeCategory,
  SEARCH_FIELDS,
  SearchField,
  SortOrder,
} from "@norish/shared/contracts";
import { recipeCategorySchema } from "@norish/shared/contracts/zod";

export type CanonicalRecipeFilters = {
  rawInput: string;
  searchTags: string[];
  /** Ids of the Ingredients a recipe must name, or a kind of one; never persisted. */
  ingredients: string[];
  /** Ids of the households the Library narrows to, the reader's own or one sharing with it
   * (ADR-0045); none is every one. Never persisted: shares come and go. */
  from: string[];
  searchFields: SearchField[];
  filterMode: FilterMode;
  sortMode: SortOrder;
  showFavoritesOnly: boolean;
  /** Only recipes the household's Pantry covers every food of (#679). */
  showPantryOnly: boolean;
  minRating: number | null;
  maxCookingTime: number | null;
  categories: RecipeCategory[];
  /**
   * Which kind of thing the Library shows. Persisted like every other field,
   * but not part of "has applied filters" and untouched by Clear filters: the
   * heading already announces it, and clearing a search must not throw a
   * reader back into a view they did not ask for (ADR-0026).
   */
  libraryType: LibraryTypeFilter;
};

export type PersistedRecipeFilters = Omit<
  CanonicalRecipeFilters,
  "rawInput" | "ingredients" | "from"
>;

export type RecipeFilterPreset = {
  id: string;
  label: string;
  apply: (filters: CanonicalRecipeFilters) => CanonicalRecipeFilters;
  isActive: (filters: CanonicalRecipeFilters) => boolean;
};

const VALID_SORT_MODES: SortOrder[] = ["titleAsc", "titleDesc", "dateAsc", "dateDesc", "none"];
const VALID_FILTER_MODES: FilterMode[] = ["AND", "OR"];

export const DEFAULT_PERSISTED_RECIPE_FILTERS: PersistedRecipeFilters = {
  searchTags: [],
  searchFields: [...DEFAULT_SEARCH_FIELDS],
  filterMode: "AND",
  sortMode: "dateDesc",
  showFavoritesOnly: false,
  showPantryOnly: false,
  minRating: null,
  maxCookingTime: null,
  categories: [],
  libraryType: DEFAULT_LIBRARY_TYPE_FILTER,
};

export const DEFAULT_RECIPE_FILTERS: CanonicalRecipeFilters = {
  rawInput: "",
  ingredients: [],
  from: [],
  ...DEFAULT_PERSISTED_RECIPE_FILTERS,
};

/** Stored filters as the Library holds them, with nothing typed in the search. */
export function canonicalRecipeFilters(filters: PersistedRecipeFilters): CanonicalRecipeFilters {
  return { ...DEFAULT_RECIPE_FILTERS, ...filters };
}

/** `filters` as persisted: without the search text, the Ingredient and the From filter, which are
 * never kept. */
export function persistedRecipeFilters({
  rawInput: _rawInput,
  ingredients: _ingredients,
  from: _from,
  ...persisted
}: CanonicalRecipeFilters): PersistedRecipeFilters {
  return persisted;
}

/** The stored fields where `filters` differs from `base`. */
export function changedRecipeFilters(
  filters: PersistedRecipeFilters,
  base: PersistedRecipeFilters
): Partial<PersistedRecipeFilters> {
  return Object.fromEntries(
    Object.entries(filters).filter(
      ([key, value]) =>
        JSON.stringify(value) !== JSON.stringify(base[key as keyof PersistedRecipeFilters])
    )
  );
}

export const RECIPE_COOKING_TIME_OPTIONS: Array<{ label: string; value: number }> = [
  { label: "< 15 min", value: 15 },
  { label: "< 30 min", value: 30 },
  { label: "< 60 min", value: 60 },
  { label: "< 2 hrs", value: 120 },
];

export function normalizePersistedRecipeFilters(data: unknown): PersistedRecipeFilters | null {
  if (typeof data !== "object" || data === null) return null;

  const d = data as Record<string, unknown>;
  const sortMode = VALID_SORT_MODES.includes(d.sortMode as SortOrder)
    ? (d.sortMode as SortOrder)
    : null;
  const filterMode = VALID_FILTER_MODES.includes(d.filterMode as FilterMode)
    ? (d.filterMode as FilterMode)
    : null;
  const searchTags = Array.isArray(d.searchTags)
    ? d.searchTags.filter((tag): tag is string => typeof tag === "string")
    : null;
  const searchFields = Array.isArray(d.searchFields)
    ? d.searchFields.filter((field): field is SearchField =>
        SEARCH_FIELDS.includes(field as SearchField)
      )
    : null;
  const showFavoritesOnly = typeof d.showFavoritesOnly === "boolean" ? d.showFavoritesOnly : null;
  const showPantryOnly = typeof d.showPantryOnly === "boolean" ? d.showPantryOnly : null;
  const minRating =
    d.minRating === null || (typeof d.minRating === "number" && d.minRating >= 0)
      ? (d.minRating as number | null)
      : null;
  const maxCookingTime =
    d.maxCookingTime === null || (typeof d.maxCookingTime === "number" && d.maxCookingTime > 0)
      ? (d.maxCookingTime as number | null)
      : null;
  const categories = Array.isArray(d.categories)
    ? d.categories.flatMap((category): RecipeCategory[] => {
        const parsed = recipeCategorySchema.safeParse(category);

        return parsed.success ? [parsed.data] : [];
      })
    : null;

  // An absent or unrecognised value is All rather than a rejection: the mobile
  // app shares this contract and will not render the chip, so its persisted
  // filters must round-trip through here without corruption.
  const libraryType = LIBRARY_TYPE_FILTERS.includes(d.libraryType as LibraryTypeFilter)
    ? (d.libraryType as LibraryTypeFilter)
    : null;

  if (sortMode === null && filterMode === null && searchFields === null) return null;

  return {
    sortMode: sortMode ?? DEFAULT_PERSISTED_RECIPE_FILTERS.sortMode,
    filterMode: filterMode ?? DEFAULT_PERSISTED_RECIPE_FILTERS.filterMode,
    searchTags: searchTags ?? DEFAULT_PERSISTED_RECIPE_FILTERS.searchTags,
    searchFields: searchFields ?? [...DEFAULT_PERSISTED_RECIPE_FILTERS.searchFields],
    showFavoritesOnly: showFavoritesOnly ?? DEFAULT_PERSISTED_RECIPE_FILTERS.showFavoritesOnly,
    showPantryOnly: showPantryOnly ?? DEFAULT_PERSISTED_RECIPE_FILTERS.showPantryOnly,
    minRating: minRating ?? DEFAULT_PERSISTED_RECIPE_FILTERS.minRating,
    maxCookingTime: maxCookingTime ?? DEFAULT_PERSISTED_RECIPE_FILTERS.maxCookingTime,
    categories: categories ?? DEFAULT_PERSISTED_RECIPE_FILTERS.categories,
    libraryType: libraryType ?? DEFAULT_PERSISTED_RECIPE_FILTERS.libraryType,
  };
}

/**
 * Toggle one search field, keeping the rule that a reader can never end up
 * searching nothing: unticking the last remaining field restores the default
 * pair rather than leaving an empty set. The rule lives here because two
 * callers now apply it — the filters context, which writes straight through,
 * and the Filters panel, which holds a working copy until Apply.
 */
export function toggleSearchFieldIn(
  fields: readonly SearchField[],
  field: SearchField
): SearchField[] {
  if (!fields.includes(field)) {
    return [...fields, field];
  }

  if (fields.length <= 1) {
    return [...DEFAULT_SEARCH_FIELDS];
  }

  return fields.filter((item) => item !== field);
}

export function hasAppliedRecipeFilters(filters: CanonicalRecipeFilters): boolean {
  return (
    filters.rawInput.trim().length > 0 ||
    filters.searchTags.length > 0 ||
    filters.ingredients.length > 0 ||
    filters.from.length > 0 ||
    filters.categories.length > 0 ||
    filters.maxCookingTime !== null ||
    filters.minRating !== null ||
    filters.showFavoritesOnly ||
    filters.showPantryOnly
  );
}

export function pantryQueryFields(pantryOnly: boolean, today?: string) {
  return { pantryOnly, ...(pantryOnly && today ? { today } : {}) };
}

export function toRecipesQueryFilters(filters: CanonicalRecipeFilters, today?: string) {
  return {
    search: filters.rawInput.trim() || undefined,
    searchFields: filters.searchFields,
    tags: filters.searchTags.length > 0 ? filters.searchTags : undefined,
    categories: filters.categories.length > 0 ? filters.categories : undefined,
    // Left out unless set: web never sets it, so its input and cache keys hold no such field.
    ...(filters.ingredients.length > 0 ? { ingredientIds: filters.ingredients } : {}),
    ...(filters.from.length > 0 ? { from: filters.from } : {}),
    filterMode: filters.filterMode,
    sortMode: filters.sortMode,
    minRating: filters.minRating ?? undefined,
    maxCookingTime: filters.maxCookingTime ?? undefined,
    type: filters.libraryType,
    // Recipe-only, and honoured by the Library union in SQL so a page of it
    // is correct. The older recipe list ignores the field.
    favoritesOnly: filters.showFavoritesOnly,
    ...pantryQueryFields(filters.showPantryOnly, today),
  };
}

export function serializeRecipeFilters(filters: CanonicalRecipeFilters) {
  const queryFilters = toRecipesQueryFilters(filters);

  return JSON.stringify(queryFilters);
}

export const RECIPE_FILTER_PRESETS: RecipeFilterPreset[] = [
  {
    id: "quick",
    label: "Quick (<30 min)",
    apply: (filters) => ({ ...filters, maxCookingTime: 30 }),
    isActive: (filters) => filters.maxCookingTime !== null && filters.maxCookingTime <= 30,
  },
  {
    id: "favorites",
    label: "Favorites",
    apply: (filters) => ({ ...filters, showFavoritesOnly: !filters.showFavoritesOnly }),
    isActive: (filters) => filters.showFavoritesOnly,
  },
  {
    id: "breakfast",
    label: "Breakfast",
    apply: (filters) => ({
      ...filters,
      categories: filters.categories.includes("Breakfast") ? [] : ["Breakfast"],
    }),
    isActive: (filters) => filters.categories.includes("Breakfast"),
  },
  {
    id: "lunch",
    label: "Lunch",
    apply: (filters) => ({
      ...filters,
      categories: filters.categories.includes("Lunch") ? [] : ["Lunch"],
    }),
    isActive: (filters) => filters.categories.includes("Lunch"),
  },
  {
    id: "dinner",
    label: "Dinner",
    apply: (filters) => ({
      ...filters,
      categories: filters.categories.includes("Dinner") ? [] : ["Dinner"],
    }),
    isActive: (filters) => filters.categories.includes("Dinner"),
  },
  {
    id: "vegetarian",
    label: "Vegetarian",
    apply: (filters) => ({
      ...filters,
      searchTags: filters.searchTags.includes("vegetarian")
        ? filters.searchTags.filter((tag) => tag !== "vegetarian")
        : [...filters.searchTags, "vegetarian"],
    }),
    isActive: (filters) => filters.searchTags.includes("vegetarian"),
  },
];
