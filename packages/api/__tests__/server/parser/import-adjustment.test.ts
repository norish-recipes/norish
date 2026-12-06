// @vitest-environment node
/**
 * Import Adjustments: what an import does to a parsed recipe before it is
 * saved, as the importer's Preferences ask — a plain title and a translation
 * through one model request, their measurement system by the shared
 * arithmetic — and that nothing it does can cost the import.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { FullRecipeInsertDTO } from "@norish/shared/contracts";
import type { UserPreferencesDto } from "@norish/shared/contracts/zod/user";

const mocked = vi.hoisted(() => ({
  generateStructured: vi.fn(),
  getUserPreferences: vi.fn(),
  isAIEnabled: vi.fn(),
  getLocaleConfig: vi.fn(),
}));

vi.mock("@norish/shared-server/ai/runtime/runtime", () => ({
  generateStructured: mocked.generateStructured,
}));

vi.mock("@norish/db/repositories/users", () => ({
  getUserPreferences: mocked.getUserPreferences,
}));

vi.mock("@norish/shared-server/config/server-config-loader", () => ({
  isAIEnabled: mocked.isAIEnabled,
  getLocaleConfig: mocked.getLocaleConfig,
}));

const logger = vi.hoisted(() => {
  const silent = { info: vi.fn(), debug: vi.fn(), warn: vi.fn(), error: vi.fn(), child: vi.fn() };

  silent.child.mockReturnValue(silent);

  return silent;
});

vi.mock("@norish/shared-server/logger", () => ({
  aiLogger: logger,
  parserLogger: logger,
  serverLogger: logger,
  createLogger: () => logger,
}));

const {
  adjustImportedRecipe,
  adjustImportedWording,
  convertImportedUnits,
  importAdjustmentPlan,
  languageName,
} = await import("@norish/api/parser/import-adjustment");

/** A recipe as a structured parse leaves it: one system, US. */
function usRecipe(overrides: Partial<FullRecipeInsertDTO> = {}): FullRecipeInsertDTO {
  return {
    name: "Authentic Japanese Katsudon",
    description: "The best katsudon you will ever make.",
    notes: "Use day-old rice.",
    url: "https://example.test/katsudon",
    servings: 2,
    systemUsed: "us",
    recipeIngredients: [
      {
        ingredientId: null,
        ingredientName: "# Pork",
        amount: null,
        unit: null,
        order: 0,
        systemUsed: "us",
      },
      {
        ingredientId: null,
        ingredientName: "pork loin",
        amount: 1,
        unit: "pound",
        order: 1,
        systemUsed: "us",
      },
      {
        ingredientId: null,
        ingredientName: "rice",
        amount: 2,
        unit: "cup",
        order: 2,
        systemUsed: "us",
      },
      {
        ingredientId: null,
        ingredientName: "eggs",
        amount: 2,
        unit: null,
        order: 3,
        systemUsed: "us",
      },
    ],
    steps: [
      {
        step: "Fry the pork at 350°F.",
        order: 0,
        systemUsed: "us",
        images: [],
        stepIngredients: [],
      },
      { step: "Cook 2 cups of rice.", order: 1, systemUsed: "us", images: [], stepIngredients: [] },
    ],
    tags: [],
    cuisines: [],
    categories: [],
    images: [],
    videos: [],
    ...overrides,
  };
}

const preferences = (stored: UserPreferencesDto) =>
  mocked.getUserPreferences.mockResolvedValue(stored);

beforeEach(() => {
  vi.clearAllMocks();
  mocked.isAIEnabled.mockResolvedValue(true);
  mocked.getLocaleConfig.mockResolvedValue({ defaultLocale: "en", locales: {} });
});

describe("languageName", () => {
  it("names a locale's language in English, formal and informal German alike", () => {
    expect(languageName("de-formal")).toBe("German");
    expect(languageName("de-informal")).toBe("German");
    expect(languageName("cs")).toBe("Czech");
    expect(languageName("pt-BR")).toBe("Brazilian Portuguese");
  });
});

describe("importAdjustmentPlan", () => {
  it("asks for nothing when the person turned nothing on", async () => {
    preferences({ locale: "de-informal", measurementSystem: "metric" });

    await expect(importAdjustmentPlan("user-1")).resolves.toEqual({
      simplifyTitle: false,
      language: null,
      system: null,
    });
  });

  it("translates into the person's language and converts into their measurement system", async () => {
    preferences({
      locale: "de-informal",
      measurementSystem: "metricWithAI",
      simplifyImportedTitles: true,
      translateImports: true,
      convertImportedUnits: true,
    });

    await expect(importAdjustmentPlan("user-1")).resolves.toEqual({
      simplifyTitle: true,
      language: "German",
      system: "metric",
    });
  });

  it("falls back to the server's default language", async () => {
    preferences({ translateImports: true });
    mocked.getLocaleConfig.mockResolvedValue({ defaultLocale: "nl", locales: {} });

    await expect(importAdjustmentPlan("user-1")).resolves.toMatchObject({ language: "Dutch" });
  });

  it("drops the wording when AI is off, and the conversion when no system is chosen", async () => {
    preferences({
      measurementSystem: "off",
      simplifyImportedTitles: true,
      translateImports: true,
      convertImportedUnits: true,
    });
    mocked.isAIEnabled.mockResolvedValue(false);

    await expect(importAdjustmentPlan("user-1")).resolves.toEqual({
      simplifyTitle: false,
      language: null,
      system: null,
    });
  });
});

describe("adjustImportedWording", () => {
  it("sends only the title and description to simplify a title", async () => {
    mocked.generateStructured.mockResolvedValue({
      title: "Katsudon",
      description: null,
      notes: null,
      ingredients: [],
      steps: [],
    });

    const adjusted = await adjustImportedWording(usRecipe(), {
      simplifyTitle: true,
      language: null,
    });

    expect(adjusted.name).toBe("Katsudon");
    expect(adjusted.description).toBe("The best katsudon you will ever make.");
    expect(adjusted.recipeIngredients).toEqual(usRecipe().recipeIngredients);

    const [request] = mocked.generateStructured.mock.calls[0]!;

    expect(request.prompt).toBe("import-adjustment");
    expect(request.sections).toEqual([
      "TASKS:\n- simplify-title",
      "TITLE: Authentic Japanese Katsudon",
      "DESCRIPTION: The best katsudon you will ever make.",
    ]);
  });

  it("translates every line and step by number, never their amounts, and keeps headings", async () => {
    mocked.generateStructured.mockResolvedValue({
      title: "Katsudon",
      description: "Das beste Katsudon.",
      notes: "Nimm Reis vom Vortag.",
      ingredients: [
        { number: 1, text: "Schwein" },
        { number: 2, text: "Schweinelende" },
        // Line 3 left out: it keeps its own text.
        { number: 4, text: "Eier" },
      ],
      steps: [
        { number: 1, text: "Das Schweinefleisch bei 350°F braten." },
        { number: 2, text: "   " },
      ],
    });

    const adjusted = await adjustImportedWording(usRecipe(), {
      simplifyTitle: true,
      language: "German",
    });

    expect(adjusted.name).toBe("Katsudon");
    expect(adjusted.description).toBe("Das beste Katsudon.");
    expect(adjusted.notes).toBe("Nimm Reis vom Vortag.");
    expect(adjusted.recipeIngredients?.map((line) => line.ingredientName)).toEqual([
      "# Schwein",
      "Schweinelende",
      "rice",
      "Eier",
    ]);
    expect(adjusted.recipeIngredients?.map((line) => [line.amount, line.unit])).toEqual([
      [null, null],
      [1, "pound"],
      [2, "cup"],
      [2, null],
    ]);
    expect(adjusted.steps?.map((step) => step.step)).toEqual([
      "Das Schweinefleisch bei 350°F braten.",
      "Cook 2 cups of rice.",
    ]);

    const [request] = mocked.generateStructured.mock.calls[0]!;

    expect(request.sections[0]).toBe("TASKS:\n- simplify-title\n- translate: into German");
    expect(request.sections).toContain("INGREDIENTS:\n1. # Pork\n2. pork loin\n3. rice\n4. eggs");
    expect(request.sections).toContain(
      "STEPS:\n1. Fry the pork at 350°F.\n2. Cook 2 cups of rice."
    );
  });

  it("keeps the parsed title when the answer's is blank", async () => {
    mocked.generateStructured.mockResolvedValue({
      title: " ",
      description: null,
      notes: null,
      ingredients: [],
      steps: [],
    });

    const adjusted = await adjustImportedWording(usRecipe(), {
      simplifyTitle: true,
      language: null,
    });

    expect(adjusted.name).toBe("Authentic Japanese Katsudon");
  });
});

describe("convertImportedUnits", () => {
  it("adds a rounded copy in the target system to a recipe written in one", () => {
    const converted = convertImportedUnits(usRecipe(), "metric");

    expect(converted.systemUsed).toBe("metric");
    expect(converted.originalSystem).toBe("us");

    const metricLines = converted.recipeIngredients?.filter((line) => line.systemUsed === "metric");

    expect(metricLines?.map((line) => [line.ingredientName, line.amount, line.unit])).toEqual([
      ["# Pork", null, null],
      ["pork loin", 455, "gram"],
      ["rice", 480, "milliliter"],
      ["eggs", 2, null],
    ]);
    expect(
      converted.steps?.filter((step) => step.systemUsed === "metric").map((step) => step.step)
    ).toEqual(["Fry the pork at 175°C.", "Cook 480 ml of rice."]);
    // The written copy is kept as it was.
    expect(converted.recipeIngredients?.filter((line) => line.systemUsed === "us")).toEqual(
      usRecipe().recipeIngredients
    );
  });

  it("shows an extraction's own copy in the target system, its amounts rounded", () => {
    const recipe = usRecipe({
      recipeIngredients: [
        {
          ingredientId: null,
          ingredientName: "milk",
          amount: 1,
          unit: "cup",
          order: 0,
          systemUsed: "us",
        },
        {
          ingredientId: null,
          ingredientName: "milk",
          amount: 236.59,
          unit: "ml",
          order: 0,
          systemUsed: "metric",
        },
      ],
      steps: [
        { step: "Warm the milk.", order: 0, systemUsed: "us", images: [], stepIngredients: [] },
        { step: "Warm the milk.", order: 0, systemUsed: "metric", images: [], stepIngredients: [] },
      ],
    });

    const converted = convertImportedUnits(recipe, "metric");

    expect(converted.systemUsed).toBe("metric");
    expect(converted.originalSystem).toBe("us");
    expect(converted.recipeIngredients?.map((line) => line.amount)).toEqual([1, 235]);
    expect(converted.steps).toHaveLength(2);
  });

  it("leaves a recipe already in the target system alone", () => {
    const recipe = usRecipe();

    expect(convertImportedUnits(recipe, "us")).toBe(recipe);
  });
});

describe("adjustImportedRecipe", () => {
  it("converts before translating, so step text is converted in the language it was written in", async () => {
    preferences({
      locale: "de-informal",
      measurementSystem: "metric",
      translateImports: true,
      convertImportedUnits: true,
    });
    mocked.generateStructured.mockResolvedValue({
      title: "Katsudon",
      description: null,
      notes: null,
      ingredients: [],
      steps: [],
    });

    const adjusted = await adjustImportedRecipe(usRecipe(), "user-1");
    const [request] = mocked.generateStructured.mock.calls[0]!;

    expect(adjusted.systemUsed).toBe("metric");
    expect(request.sections.at(-1)).toContain("Fry the pork at 175°C.");
  });

  it("saves the recipe as parsed when the model fails", async () => {
    preferences({ simplifyImportedTitles: true });
    mocked.generateStructured.mockRejectedValue(new Error("provider down"));

    const recipe = usRecipe();

    await expect(adjustImportedRecipe(recipe, "user-1")).resolves.toBe(recipe);
    expect(logger.warn).toHaveBeenCalled();
  });

  it("saves the recipe as parsed when the Preferences cannot be read", async () => {
    mocked.getUserPreferences.mockRejectedValue(new Error("db down"));

    const recipe = usRecipe();

    await expect(adjustImportedRecipe(recipe, "user-1")).resolves.toBe(recipe);
  });

  it("asks the model nothing when the person turned nothing on", async () => {
    preferences({});

    const recipe = usRecipe();

    await expect(adjustImportedRecipe(recipe, "user-1")).resolves.toBe(recipe);
    expect(mocked.generateStructured).not.toHaveBeenCalled();
  });
});
