import { describe, expect, it } from "vitest";

import type { UnitsMap } from "@norish/config/zod/server-config";
import type { FullRecipeDTO, MeasurementSystem, RecipeCategory } from "@norish/shared/contracts";

import type { ParsedIngredient, RecipeGalleryMedia, Step } from "../recipe-editor";
import { isRecipeFormDirty } from "../recipe-editor";

interface RecipeFormState {
  name: string;
  description: string;
  notes: string;
  url: string;
  servings: number;
  prepMinutes: number | null;
  cookMinutes: number | null;
  totalMinutes: number | null;
  tags: string[];
  categories: RecipeCategory[];
  ingredients: ParsedIngredient[];
  steps: Step[];
  systemUsed: MeasurementSystem;
  media: RecipeGalleryMedia[];
  calories: number | null;
  fat: number | null;
  carbs: number | null;
  protein: number | null;
  provenance: {
    originCountry: string | null;
    originCountryName: string | null;
    originRegion: string;
    provenanceNote: string;
    cuisineIds: string[];
  };
}

const units = {} satisfies UnitsMap;

const baseRecipe: FullRecipeDTO = {
  id: "11111111-1111-4111-8111-111111111111",
  userId: "user-1",
  name: "Chocolate Cake",
  description: "Rich and simple",
  url: "https://example.com/cake",
  youtubeUrl: "",
  servings: 8,
  prepMinutes: 20,
  cookMinutes: 35,
  totalMinutes: 55,
  notes: "Cool fully before slicing",
  systemUsed: "metric",
  originalSystem: null,
  calories: 420,
  fat: "12.5",
  carbs: "60",
  protein: "8",
  originCountry: "IT",
  originCountryName: "Italia",
  originRegion: "Lazio",
  provenanceNote: "A Roman classic.",
  dishColor: null,
  youtubeVideoId: null,
  cuisines: [{ id: "id-italian", name: "Italian", version: 1 }],
  createdAt: new Date("2026-05-01T10:00:00.000Z"),
  updatedAt: new Date("2026-05-01T10:00:00.000Z"),
  categories: ["Dinner"],
  version: 3,
  recipeIngredients: [
    {
      id: "22222222-2222-4222-8222-222222222222",
      ingredientId: null,
      ingredientName: "Flour",
      amount: 200,
      unit: "g",
      order: 0,
      systemUsed: "metric",
      version: 1,
    },
    {
      id: "33333333-3333-4333-8333-333333333333",
      ingredientId: null,
      ingredientName: "Flour",
      amount: 7,
      unit: "oz",
      order: 0,
      systemUsed: "us",
      version: 1,
    },
  ],
  steps: [
    {
      step: "Mix ingredients",
      systemUsed: "metric",
      order: 0,
      version: 1,
      images: [{ id: "step-img-1", image: "/steps/mix.jpg", order: 0, version: 1 }],
      stepIngredients: [{ ingredientOrder: 0, share: 0.5, order: 0 }],
    },
    {
      step: "Mix ingredients",
      systemUsed: "us",
      order: 0,
      version: 1,
      images: [],
      stepIngredients: [],
    },
  ],
  tags: [
    { name: "dessert", version: 1 },
    { name: "baking", version: 1 },
  ],
  author: undefined,
  images: [
    {
      id: "image-1",
      image: "/recipes/cake-primary.jpg",
      order: 0,
      generated: false,
      version: 1,
    },
    {
      id: "image-2",
      image: "/recipes/cake-slice.jpg",
      order: 1,
      generated: false,
      version: 1,
    },
  ],
  videos: [
    {
      id: "video-1",
      video: "/recipes/cake.mp4",
      thumbnail: "/recipes/cake-thumb.jpg",
      duration: 120,
      order: 2,
      version: 1,
    },
  ],
};

function createInitialCurrent(overrides: Partial<RecipeFormState> = {}): RecipeFormState {
  return {
    name: "Chocolate Cake",
    description: "Rich and simple",
    notes: "Cool fully before slicing",
    url: "https://example.com/cake",
    youtubeUrl: "",
    servings: 8,
    prepMinutes: 20,
    cookMinutes: 35,
    totalMinutes: 55,
    tags: ["dessert", "baking"],
    categories: ["Dinner"],
    ingredients: [
      {
        id: "22222222-2222-4222-8222-222222222222",
        version: 1,
        ingredientName: "Flour",
        amount: 200,
        unit: "g",
        order: 0,
        systemUsed: "metric",
      },
    ],
    steps: [
      {
        step: "Mix ingredients",
        systemUsed: "metric",
        order: 0,
        version: 1,
        images: [{ id: "step-img-1", image: "/steps/mix.jpg", order: 0, version: 1 }],
        stepIngredients: [{ ingredientOrder: 0, share: 0.5, order: 0 }],
      },
    ],
    systemUsed: "metric",
    media: [
      {
        id: "image-1",
        type: "image",
        src: "/recipes/cake-primary.jpg",
        order: 0,
        version: 1,
      },
      {
        id: "image-2",
        type: "image",
        src: "/recipes/cake-slice.jpg",
        order: 1,
        version: 1,
      },
      {
        id: "video-1",
        type: "video",
        src: "/recipes/cake.mp4",
        thumbnail: "/recipes/cake-thumb.jpg",
        duration: 120,
        order: 2,
        version: 1,
      },
    ],
    calories: 420,
    fat: 12.5,
    carbs: 60,
    protein: 8,
    provenance: {
      originCountry: "IT",
      originCountryName: "Italia",
      originRegion: "Lazio",
      provenanceNote: "A Roman classic.",
      cuisineIds: ["id-italian"],
    },
    ...overrides,
  };
}

function renderDirtyState(options: {
  current: RecipeFormState;
  initialData?: FullRecipeDTO;
  initializedRecipeId?: string | null;
  mode?: "create" | "edit";
}) {
  const mode = options.mode ?? "edit";
  const initializedRecipeId =
    options.initializedRecipeId === undefined ? baseRecipe.id : options.initializedRecipeId;
  // The editor reports nothing until an edit has seeded its lines and steps.
  const ready =
    mode !== "edit" || !options.initialData || initializedRecipeId === options.initialData.id;
  const dirty =
    ready &&
    isRecipeFormDirty(options.current, mode, options.initialData, {
      locale: "en",
      units,
      unitStyle: "written",
    });

  return { result: { current: dirty } };
}

describe("isRecipeFormDirty", () => {
  it("returns false for an unchanged initialized edit form", () => {
    const { result } = renderDirtyState({
      current: createInitialCurrent(),
      initialData: baseRecipe,
    });

    expect(result.current).toBe(false);
  });

  it("does not report dirty before edit ingredients and steps have been initialized", () => {
    const { result } = renderDirtyState({
      current: createInitialCurrent({ name: "" }),
      initialData: baseRecipe,
      initializedRecipeId: null,
    });

    expect(result.current).toBe(false);
  });

  it("reports text field changes", () => {
    const { result } = renderDirtyState({
      current: createInitialCurrent({ name: "Chocolate Layer Cake" }),
      initialData: baseRecipe,
    });

    expect(result.current).toBe(true);
  });

  it("reports ingredient changes", () => {
    const { result } = renderDirtyState({
      current: createInitialCurrent({
        ingredients: [
          {
            id: "22222222-2222-4222-8222-222222222222",
            version: 1,
            ingredientName: "Cake flour",
            amount: 200,
            unit: "g",
            order: 0,
            systemUsed: "metric",
          },
        ],
      }),
      initialData: baseRecipe,
    });

    expect(result.current).toBe(true);
  });

  it("reports instruction image changes", () => {
    const { result } = renderDirtyState({
      current: createInitialCurrent({
        steps: [
          {
            step: "Mix ingredients",
            systemUsed: "metric",
            order: 0,
            version: 1,
            images: [],
            stepIngredients: [{ ingredientOrder: 0, share: 0.5, order: 0 }],
          },
        ],
      }),
      initialData: baseRecipe,
    });

    expect(result.current).toBe(true);
  });

  it("reports Step Ingredient chip edits as edits", () => {
    const { result } = renderDirtyState({
      current: createInitialCurrent({
        steps: [
          {
            step: "Mix ingredients",
            systemUsed: "metric",
            order: 0,
            version: 1,
            images: [{ id: "step-img-1", image: "/steps/mix.jpg", order: 0, version: 1 }],
            // The share moved from a half to a third: nothing else changed.
            stepIngredients: [{ ingredientOrder: 0, share: 1 / 3, order: 0 }],
          },
        ],
      }),
      initialData: baseRecipe,
    });

    expect(result.current).toBe(true);
  });

  it("reports media gallery reorder changes", () => {
    const current = createInitialCurrent();

    const { result } = renderDirtyState({
      current: {
        ...current,
        media: [current.media[1]!, current.media[0]!, current.media[2]!],
      },
      initialData: baseRecipe,
    });

    expect(result.current).toBe(true);
  });

  it("reports tag, category, timing, and nutrition changes", () => {
    const { result } = renderDirtyState({
      current: createInitialCurrent({
        tags: ["dessert", "baking", "party"],
        categories: ["Dinner", "Snack"],
        prepMinutes: 25,
        fat: 13,
      }),
      initialData: baseRecipe,
    });

    expect(result.current).toBe(true);
  });

  it("uses only the recipe active measurement system as the edit baseline", () => {
    const { result } = renderDirtyState({
      current: createInitialCurrent(),
      initialData: baseRecipe,
    });

    expect(result.current).toBe(false);
  });

  it("reports dirty when the active measurement system changes", () => {
    const { result } = renderDirtyState({
      current: createInitialCurrent({
        systemUsed: "us",
        ingredients: [
          {
            id: "33333333-3333-4333-8333-333333333333",
            version: 1,
            ingredientName: "Flour",
            amount: 7,
            unit: "oz",
            order: 0,
            systemUsed: "us",
          },
        ],
        steps: [
          {
            step: "Mix ingredients",
            systemUsed: "us",
            order: 0,
            version: 1,
            images: [],
          },
        ],
      }),
      initialData: baseRecipe,
    });

    expect(result.current).toBe(true);
  });

  it("treats a create form with empty defaults as clean", () => {
    const { result } = renderDirtyState({
      current: {
        name: "",
        description: "",
        notes: "",
        url: "",
        youtubeUrl: "",
        servings: 1,
        prepMinutes: null,
        cookMinutes: null,
        totalMinutes: null,
        tags: [],
        categories: [],
        ingredients: [],
        steps: [],
        systemUsed: "metric",
        media: [],
        calories: null,
        fat: null,
        carbs: null,
        protein: null,
        provenance: {
          originCountry: null,
          originCountryName: null,
          originRegion: "",
          provenanceNote: "",
          cuisineIds: [],
        },
      },
      initialData: undefined,
      initializedRecipeId: null,
      mode: "create",
    });

    expect(result.current).toBe(false);
  });

  it("reports an edited provenance group as dirty", () => {
    const { result } = renderDirtyState({
      current: createInitialCurrent({
        provenance: {
          originCountry: "IT",
          originCountryName: "Italia",
          originRegion: "Sicily",
          provenanceNote: "A Roman classic.",
          cuisineIds: ["id-italian"],
        },
      }),
      initialData: baseRecipe,
    });

    expect(result.current).toBe(true);
  });

  it("reports a cleared provenance group as dirty", () => {
    const { result } = renderDirtyState({
      current: createInitialCurrent({
        provenance: {
          originCountry: null,
          originCountryName: null,
          originRegion: "",
          provenanceNote: "",
          cuisineIds: [],
        },
      }),
      initialData: baseRecipe,
    });

    expect(result.current).toBe(true);
  });

  it("reports a create form as dirty after input", () => {
    const { result } = renderDirtyState({
      current: {
        name: "New Recipe",
        description: "",
        notes: "",
        url: "",
        youtubeUrl: "",
        servings: 1,
        prepMinutes: null,
        cookMinutes: null,
        totalMinutes: null,
        tags: [],
        categories: [],
        ingredients: [],
        steps: [],
        systemUsed: "metric",
        media: [],
        calories: null,
        fat: null,
        carbs: null,
        protein: null,
        provenance: {
          originCountry: null,
          originCountryName: null,
          originRegion: "",
          provenanceNote: "",
          cuisineIds: [],
        },
      },
      initialData: undefined,
      initializedRecipeId: null,
      mode: "create",
    });

    expect(result.current).toBe(true);
  });
});
