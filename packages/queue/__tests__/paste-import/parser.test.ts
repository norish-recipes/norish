// @vitest-environment node

import { describe, expect, it, vi } from "vitest";

import type { UnitsMap } from "@norish/config/zod/server-config";
import defaultUnits from "@norish/config/units.default.json";
import { getUnits } from "@norish/shared-server/config/server-config-loader";
import { GOLDEN_LINES } from "@norish/shared/__tests__/lib/golden-lines";
import { BUILT_IN_CATEGORIES } from "@norish/shared/lib/categories";
import { sortSourceCategories } from "@norish/shared/lib/category-matcher";

const mockNormalizeRecipeFromJson = vi.fn(
  async (node: Record<string, unknown>, recipeId: string) => ({
    id: recipeId,
    name: String(node.name ?? "Recipe"),
    description: null,
    notes: null,
    url: typeof node.url === "string" ? node.url : null,
    image: null,
    servings: 1,
    prepMinutes: null,
    cookMinutes: null,
    totalMinutes: null,
    calories: null,
    fat: null,
    carbs: null,
    protein: null,
    systemUsed: "metric",
    recipeIngredients: [
      {
        ingredientId: null,
        ingredientName: "Ingredient",
        amount: 1,
        unit: null,
        systemUsed: "metric",
        order: 0,
      },
    ],
    steps: [{ step: "Step", order: 1, systemUsed: "metric" }],
    tags: [],
    categories: [],
    images: [],
    videos: [],
  })
);
const mockParseCategories = vi.fn((value: unknown, household?: readonly string[]) =>
  sortSourceCategories(typeof value === "string" ? value.split(",") : [], household ?? [])
);
const mockParseTags = vi.fn((value: unknown) =>
  Array.isArray(value)
    ? value
        .filter((entry): entry is string => typeof entry === "string")
        .map((entry) => ({ name: entry.toLowerCase() }))
    : []
);
const mockExtractRecipeNodesFromJsonValue = vi.fn((input: unknown) => {
  const rootNodes = Array.isArray(input) ? input : [input];

  return rootNodes.flatMap((node) => {
    if (!node || typeof node !== "object") {
      return [];
    }

    const record = node as Record<string, unknown>;

    if (record["@type"] === "Recipe") {
      return [record];
    }

    if (Array.isArray(record["@graph"])) {
      return (record["@graph"] as unknown[]).filter(
        (entry): entry is Record<string, unknown> =>
          !!entry &&
          typeof entry === "object" &&
          (entry as Record<string, unknown>)["@type"] === "Recipe"
      );
    }

    return [];
  });
});

vi.mock("@norish/shared-server/config/server-config-loader", () => ({
  getUnits: vi.fn().mockResolvedValue({}),
}));

vi.mock("@norish/queue/api-handlers", () => ({
  requireQueueApiHandler: vi.fn(
    (name: string) =>
      ({
        extractRecipeNodesFromJsonValue: mockExtractRecipeNodesFromJsonValue,
        normalizeRecipeFromJson: mockNormalizeRecipeFromJson,
        parseCategories: mockParseCategories,
        parseTags: mockParseTags,
      })[name]
  ),
}));

describe("preparePasteImport", () => {
  it("prepares batch IDs for JSON-LD arrays", async () => {
    const { preparePasteImport } = await import("../../src/paste-import/parser");

    const result = await preparePasteImport(
      JSON.stringify([
        {
          "@context": "https://schema.org",
          "@type": "Recipe",
          name: "First",
          recipeIngredient: ["1 egg"],
          recipeInstructions: ["Mix"],
          aggregateRating: { ratingValue: 4.5 },
        },
        {
          "@context": "https://schema.org",
          "@graph": [
            {
              "@type": "Recipe",
              name: "Second",
              recipeIngredient: ["2 eggs"],
              recipeInstructions: ["Bake"],
            },
          ],
        },
      ]),
      false,
      BUILT_IN_CATEGORIES
    );

    expect(result.recipeIds).toHaveLength(2);
    expect(result.structuredRecipes).toHaveLength(2);
    expect(result.structuredRecipes?.[0]?.importedRating).toBe(4.5);
    expect(result.structuredRecipes?.map((recipe) => recipe.recipeId)).toEqual(
      result.structuredRecipes?.map((recipe) => recipe.recipe.id)
    );
    expect(mockNormalizeRecipeFromJson).toHaveBeenCalledTimes(2);
    expect(mockNormalizeRecipeFromJson.mock.calls[0]?.[1]).toBe(
      result.structuredRecipes?.[0]?.recipeId
    );
    expect(mockNormalizeRecipeFromJson.mock.calls[1]?.[1]).toBe(
      result.structuredRecipes?.[1]?.recipeId
    );
  });

  it("normalizes pasted recipes five at a time, so photo downloads don't pile up", async () => {
    const normalize = mockNormalizeRecipeFromJson.getMockImplementation()!;
    let running = 0;
    let most = 0;
    const tracked: typeof normalize = async (node, recipeId) => {
      most = Math.max(most, ++running);
      await new Promise((resolve) => setTimeout(resolve, 0));
      running--;

      return normalize(node, recipeId);
    };

    const names = ["One", "Two", "Three", "Four", "Five", "Six", "Seven"];

    names.forEach(() => mockNormalizeRecipeFromJson.mockImplementationOnce(tracked));

    const { preparePasteImport } = await import("../../src/paste-import/parser");
    const prepared = await preparePasteImport(
      JSON.stringify(names.map((name) => ({ "@type": "Recipe", name }))),
      false,
      BUILT_IN_CATEGORIES
    );

    expect(most).toBe(5);
    expect(prepared.structuredRecipes?.map(({ recipe }) => recipe.name)).toEqual(names);
  });

  it("preserves source URL from pasted JSON-LD", async () => {
    const { preparePasteImport } = await import("../../src/paste-import/parser");

    const result = await preparePasteImport(
      JSON.stringify({
        "@context": "https://schema.org",
        "@type": "Recipe",
        name: "Linked Recipe",
        url: "https://example.com/linked-recipe",
        recipeIngredient: ["1 egg"],
        recipeInstructions: ["Mix"],
      }),
      false,
      BUILT_IN_CATEGORIES
    );

    expect(result.structuredRecipes?.[0]?.recipe.url).toBe("https://example.com/linked-recipe");
  });

  it("stores a pasted recipe's lines as the shared parse reads them", async () => {
    const { preparePasteImport } = await import("../../src/paste-import/parser");

    vi.mocked(getUnits).mockResolvedValueOnce(defaultUnits as UnitsMap);

    const result = await preparePasteImport(
      JSON.stringify({
        title: "Golden",
        ingredients: GOLDEN_LINES.map(({ text }) => text),
        steps: ["Cook"],
      }),
      false,
      BUILT_IN_CATEGORIES
    );

    expect(
      result.structuredRecipes?.[0]?.recipe.recipeIngredients?.map(
        ({ amount, unit, ingredientName }) => ({ amount, unit, name: ingredientName })
      )
    ).toEqual(GOLDEN_LINES.map(({ line: { amountMax: _, ...line } }) => line));
  });

  it("normalizes YAML aliases, tags, and source URL", async () => {
    const { preparePasteImport } = await import("../../src/paste-import/parser");

    const result = await preparePasteImport(
      `
title: Fancy Toast
ingredients:
  - 2 slices bread
steps:
  - Toast the bread
tags: breakfast, quick, breakfast
categories: Breakfast
image: https://example.com/image.jpg
video: https://example.com/video.mp4
sourceUrl: https://example.com/fancy-toast
rating: 3.6
`,
      false,
      BUILT_IN_CATEGORIES
    );

    expect(result.recipeIds).toHaveLength(1);
    expect(result.structuredRecipes?.[0]?.recipeId).toBe(result.structuredRecipes?.[0]?.recipe.id);
    expect(result.structuredRecipes?.[0]?.recipe.tags).toEqual([
      { name: "breakfast" },
      { name: "quick" },
    ]);
    expect(result.structuredRecipes?.[0]?.recipe.images).toEqual([
      { image: "https://example.com/image.jpg", order: 0 },
    ]);
    expect(result.structuredRecipes?.[0]?.recipe.videos).toEqual([
      {
        video: "https://example.com/video.mp4",
        thumbnail: null,
        duration: null,
        order: 0,
      },
    ]);
    expect(result.structuredRecipes?.[0]?.recipe.url).toBe("https://example.com/fancy-toast");
    expect(result.structuredRecipes?.[0]?.importedRating).toBe(3.6);
  });

  it("sorts YAML categories through the household's list, an unmatched one a Tag", async () => {
    const { preparePasteImport } = await import("../../src/paste-import/parser");

    const result = await preparePasteImport(
      `
title: Tiramisu
ingredients:
  - 250 g mascarpone
steps:
  - Layer
tags: italian
categories: dessert, Holiday
`,
      false,
      [...BUILT_IN_CATEGORIES, "Dessert"]
    );

    expect(result.structuredRecipes?.[0]?.recipe.categories).toEqual(["Dessert"]);
    expect(result.structuredRecipes?.[0]?.recipe.tags).toEqual([
      { name: "italian" },
      { name: "holiday" },
    ]);
  });

  it("hands the household's list to JSON-LD normalization", async () => {
    const { preparePasteImport } = await import("../../src/paste-import/parser");
    const household = [...BUILT_IN_CATEGORIES, "Drinks"];

    await preparePasteImport(
      JSON.stringify({
        "@type": "Recipe",
        name: "Margarita",
        recipeIngredient: ["tequila"],
        recipeInstructions: ["Shake"],
      }),
      false,
      household
    );

    expect(mockNormalizeRecipeFromJson).toHaveBeenLastCalledWith(
      expect.anything(),
      expect.any(String),
      household
    );
  });

  it.each([
    ["YAML", "title: Trail mix\ningredients:\n  - 200 g nuts\n  - 100 g raisins"],
    ["YAML with an empty list", "title: Trail mix\ningredients:\n  - 200 g nuts\nsteps: []"],
  ])("keeps a recipe without steps pasted as %s", async (_case, text) => {
    const { preparePasteImport } = await import("../../src/paste-import/parser");

    const result = await preparePasteImport(text, false, BUILT_IN_CATEGORIES);

    expect(result.structuredRecipes?.[0]?.recipe).toMatchObject({ name: "Trail mix", steps: [] });
    expect(result.structuredRecipes?.[0]?.recipe.recipeIngredients).not.toHaveLength(0);
  });

  it("keeps a recipe without steps pasted as JSON-LD, and drops one with nothing to cook", async () => {
    const { preparePasteImport } = await import("../../src/paste-import/parser");
    const node = { "@type": "Recipe", name: "Trail mix" };
    const recipe = await mockNormalizeRecipeFromJson(node, "recipe-1");

    mockNormalizeRecipeFromJson
      .mockResolvedValueOnce({ ...recipe, steps: [] })
      .mockResolvedValueOnce({ ...recipe, recipeIngredients: [], steps: [] });

    const result = await preparePasteImport(
      JSON.stringify([node, node]),
      false,
      BUILT_IN_CATEGORIES
    );

    expect(result.structuredRecipes).toHaveLength(1);
    expect(result.structuredRecipes?.[0]?.recipe.steps).toEqual([]);
  });

  it.each([
    ["only a title", "title: Trail mix"],
    ["steps it cannot read", "title: Trail mix\ningredients:\n  - nuts\nsteps:\n  - text: Mix"],
    ["ingredients it cannot read", "title: Mix\ningredients:\n  - name: nuts\nsteps:\n  - Mix"],
  ])("rejects YAML with %s", async (_case, text) => {
    const { preparePasteImport } = await import("../../src/paste-import/parser");

    await expect(preparePasteImport(text, false, BUILT_IN_CATEGORIES)).rejects.toThrow(
      "No valid recipes found in structured paste input."
    );
  });

  it("rejects structured input when no valid recipes remain", async () => {
    const { preparePasteImport } = await import("../../src/paste-import/parser");

    await expect(
      preparePasteImport(
        `
title: Broken Recipe
ingredients: not-an-array
steps:
  - Step one
`,
        false,
        BUILT_IN_CATEGORIES
      )
    ).rejects.toThrow("No valid recipes found in structured paste input.");
  });

  it("preserves AI fallback when forceAI is enabled", async () => {
    const { preparePasteImport } = await import("../../src/paste-import/parser");

    const result = await preparePasteImport(
      '{"@type":"Recipe","name":"Ignored","recipeIngredient":["1 egg"],"recipeInstructions":["Mix"]}',
      true,
      BUILT_IN_CATEGORIES
    );

    expect(result.recipeIds).toHaveLength(1);
    expect(result.structuredRecipes).toBeUndefined();
    expect(result.forceAI).toBe(true);
  });

  it("enforces the paste limit per structured recipe instead of on the total payload", async () => {
    const { MAX_RECIPE_PASTE_CHARS } = await import("@norish/shared/contracts/uploads");
    const { preparePasteImport } = await import("../../src/paste-import/parser");

    const oversizedTitle = "a".repeat(MAX_RECIPE_PASTE_CHARS + 1);

    await expect(
      preparePasteImport(
        `
- title: ${oversizedTitle}
  ingredients:
    - 1 egg
  steps:
    - Mix
`,
        false,
        BUILT_IN_CATEGORIES
      )
    ).rejects.toThrow(`Each pasted recipe must be at most ${MAX_RECIPE_PASTE_CHARS} characters.`);
  });
});
