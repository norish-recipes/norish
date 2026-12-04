import JSZip from "jszip";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

// @vitest-environment node

const mockFindExistingRecipe = vi.fn();
const mockCreateRecipeWithRefs = vi.fn();
const mockUpdateRecipeWithRefs = vi.fn();
const mockDashboardRecipe = vi.fn();
const mockRateRecipe = vi.fn();
const mockAddFavorite = vi.fn();
const mockListCuisines = vi.fn();
const mockCreateCookbook = vi.fn();
const mockAddRecipeToCookbook = vi.fn();

vi.mock("node:fs/promises", () => ({
  default: {
    access: vi.fn().mockRejectedValue(new Error("missing")),
    mkdir: vi.fn(),
    cp: vi.fn(),
    rm: vi.fn(),
  },
}));

const mockServerConfig = vi.hoisted(() => ({ UPLOADS_DIR: "/tmp/uploads", DEMO_MODE: false }));
const mockSaveVideoBytes = vi.hoisted(() => vi.fn());

vi.mock("@norish/config/env-config-server", () => ({ SERVER_CONFIG: mockServerConfig }));

// The archives here are older than line format 2, so their lines are read with the units map.
vi.mock("@norish/db/repositories/units", async () => ({
  getUnits: vi.fn(async () => (await import("@norish/config/units.default.json")).default),
}));

// Resolving the lines is the resolver's concern, not the import loop's.
vi.mock("@norish/shared-server/ingredients/recipe-lines", () => ({
  withResolvedIngredients: vi.fn(async (payload: object) => ({
    ...payload,
    ingredientResolutions: new Map(),
  })),
  createResolvedRecipe: vi.fn(async (id: string, userId: unknown, payload: object) =>
    mockCreateRecipeWithRefs(id, userId, { ...payload, ingredientResolutions: new Map() })
  ),
  updateResolvedRecipe: vi.fn(
    async (id: string, userId: unknown, payload: object, _actor: unknown, version?: number) =>
      version === undefined
        ? mockUpdateRecipeWithRefs(id, userId, { ...payload, ingredientResolutions: new Map() })
        : mockUpdateRecipeWithRefs(
            id,
            userId,
            { ...payload, ingredientResolutions: new Map() },
            version
          )
  ),
}));

vi.mock("@norish/db", () => ({
  findExistingRecipe: mockFindExistingRecipe,
  createRecipeWithRefs: mockCreateRecipeWithRefs,
  updateRecipeWithRefs: mockUpdateRecipeWithRefs,
  dashboardRecipe: mockDashboardRecipe,
}));

vi.mock("@norish/db/repositories/ratings", () => ({
  rateRecipe: mockRateRecipe,
}));

vi.mock("@norish/db/repositories/favorites", () => ({
  addFavorite: mockAddFavorite,
}));

vi.mock("@norish/db/repositories/cookbooks", () => ({
  findOwnCookbookIdByTitle: vi.fn().mockResolvedValue(null),
  createCookbook: mockCreateCookbook,
  addRecipeToCookbook: mockAddRecipeToCookbook,
}));

vi.mock("@norish/db/repositories/list-entries", () => ({
  listEntryNames: vi.fn().mockResolvedValue([]),
  listEntryRows: mockListCuisines,
}));

vi.mock("@norish/shared-server/media/storage", () => ({
  saveImageBytes: vi.fn().mockResolvedValue("/recipes/mock/image.jpg"),
  saveStepImageBytes: vi.fn().mockResolvedValue("/recipes/mock/steps/image.jpg"),
  saveVideoBytes: mockSaveVideoBytes,
}));

// The other format parsers pull in the media/config stack at module load;
// they are inert for a Norish archive, so stub them out. The Norish parser
// itself stays real — it is what this suite exercises.
vi.mock("@norish/shared-server/archive/mela-parser", () => ({
  parseMelaArchive: vi.fn(),
  parseMelaRecipeToDTO: vi.fn(),
}));

// Extraction is pinned by media/dish-color.test.ts; the sentinel proves the
// importer derives its own colour rather than trusting the archive's.
vi.mock("@norish/shared-server/media/dish-color", () => ({
  withDishColor: vi.fn(async (dto: Record<string, unknown>) => ({
    ...dto,
    dishColor: "#0e6b3a",
  })),
  withDishColorForUpdate: vi.fn(async (data: Record<string, unknown>) => ({
    ...data,
    dishColor: "#0e6b3a",
  })),
}));

vi.mock("@norish/shared-server/archive/mealie-parser", () => ({
  parseMealieArchive: vi.fn(),
  parseMealieRecipeToDTO: vi.fn(),
  extractMealieRecipeImage: vi.fn(),
  buildMealieLookups: vi.fn(),
}));

vi.mock("@norish/shared-server/archive/mealie-legacy-parser", () => ({
  detectMealieLegacyArchive: vi.fn().mockResolvedValue(0),
  extractMealieLegacyImage: vi.fn(),
  extractMealieLegacyRecipes: vi.fn(),
  parseMealieLegacyRecipeToDTO: vi.fn(),
}));

vi.mock("@norish/shared-server/archive/tandoor-parser", () => ({
  extractTandoorRecipes: vi.fn(),
  parseTandoorRecipeToDTO: vi.fn(),
}));

vi.mock("@norish/shared-server/archive/recipe-keeper-parser", () => ({
  readRecipeKeeperHtml: vi.fn().mockResolvedValue(null),
  countRecipeKeeperRecipes: vi.fn(),
  extractRecipeKeeperRecipes: vi.fn(),
  parseRecipeKeeperRecipeToDTO: vi.fn(),
}));

vi.mock("@norish/shared-server/archive/paprika-parser", () => ({
  extractPaprikaRecipes: vi.fn(),
  parsePaprikaRecipeToDTO: vi.fn(),
}));

const FOLDER_KEY = "11111111-1111-4111-8111-111111111111";
const FRENCH_CUISINE_ID = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

function buildManifest(overrides: Record<string, unknown> = {}) {
  return {
    format: "norish-recipes",
    formatVersion: 1,
    exportedAt: "2026-08-15T12:00:00.000Z",
    exporter: { name: "Mika", origin: "https://norish.example.com" },
    recipeCount: 1,
    ...overrides,
  };
}

function buildArchiveRecipeJson(overrides: Record<string, unknown> = {}) {
  return {
    name: "Archived Soup",
    description: "From another instance",
    url: "https://example.com/soup",
    servings: 2,
    systemUsed: "metric",
    categories: [],
    tags: [],
    cuisines: ["french", "Klingon"],
    recipeIngredients: [],
    steps: [],
    image: null,
    images: [],
    videos: [],
    rating: 4,
    favorite: true,
    authorName: "Somebody Else",
    ...overrides,
  };
}

async function buildArchiveBytes(
  recipes: Array<{ folderKey: string; json: string }>,
  manifest: Record<string, unknown> = buildManifest()
) {
  const zip = new JSZip();

  zip.file("manifest.json", JSON.stringify(manifest));
  for (const { folderKey, json } of recipes) {
    zip.file(`${folderKey}/recipe.json`, json);
  }

  return Buffer.from(await zip.generateAsync({ type: "uint8array" }));
}

let parser: typeof import("@norish/shared-server/archive/parser");

// Loaded once, in a hook: the parser's import graph is heavy, and loaded
// inside a test it spent that test's 5 s budget on a busy machine.
beforeAll(async () => {
  parser = await import("@norish/shared-server/archive/parser");
});

describe("norish archive rides the shared import loop", () => {
  beforeEach(() => {
    mockListCuisines.mockResolvedValue([{ id: FRENCH_CUISINE_ID, name: "French", version: 1 }]);
    mockFindExistingRecipe.mockResolvedValue(null);
    mockCreateRecipeWithRefs.mockImplementation(async (recipeId) => ({
      status: "inserted",
      recipeId,
    }));
    mockDashboardRecipe.mockImplementation(async (recipeId) => ({
      id: recipeId,
      name: "Archived Soup",
    }));
  });

  it("detects the format and creates recipes with freshly minted ids", async () => {
    const zipBytes = await buildArchiveBytes([
      { folderKey: FOLDER_KEY, json: JSON.stringify(buildArchiveRecipeJson()) },
    ]);

    const info = await parser.getArchiveInfo(await JSZip.loadAsync(zipBytes));

    expect(info).toEqual({ format: parser.ArchiveFormat.NORISH, count: 1 });

    const result = await parser.importArchive(
      { userId: "user-1", householdId: "household-1", isServerAdmin: false },
      zipBytes
    );

    expect(result.imported).toHaveLength(1);
    expect(result.errors).toHaveLength(0);

    const [createdId, createdUserId, dto] = mockCreateRecipeWithRefs.mock.calls[0]!;

    expect(createdUserId).toBe("user-1");
    expect(createdId).toEqual(expect.any(String));
    expect(createdId).not.toBe(FOLDER_KEY);
    expect(dto).toMatchObject({
      id: createdId,
      name: "Archived Soup",
      cuisines: [FRENCH_CUISINE_ID],
    });
  });

  it("imports an older release's 1 | – | EL Austernsauce as 1 tablespoon Austernsauce", async () => {
    const line = (amount: number, unit: string | null, ingredientName: string, order: number) => ({
      ingredientId: null,
      ingredientName,
      amount,
      unit,
      systemUsed: "metric",
      order,
      foods: [ingredientName],
    });
    const zipBytes = await buildArchiveBytes([
      {
        folderKey: FOLDER_KEY,
        json: JSON.stringify(
          buildArchiveRecipeJson({
            recipeIngredients: [line(1, null, "EL Austernsauce", 0), line(2, "el", "Öl", 1)],
          })
        ),
      },
    ]);

    await parser.importArchive(
      { userId: "user-1", householdId: "household-1", isServerAdmin: false },
      zipBytes
    );

    const dto = mockCreateRecipeWithRefs.mock.calls[0]![2];

    // A rewritten name's foods are read from it, not from the archive's old text.
    expect(dto.recipeIngredients).toEqual([
      expect.objectContaining({ amount: 1, unit: "tablespoon", ingredientName: "Austernsauce" }),
      expect.objectContaining({
        amount: 2,
        unit: "tablespoon",
        ingredientName: "Öl",
        foodTexts: ["Öl"],
      }),
    ]);
    expect(dto.recipeIngredients[0]).not.toHaveProperty("foodTexts");
  });

  it("applies the archived rating and favourite to the created recipe", async () => {
    const zipBytes = await buildArchiveBytes([
      { folderKey: FOLDER_KEY, json: JSON.stringify(buildArchiveRecipeJson()) },
    ]);

    await parser.importArchive(
      { userId: "user-1", householdId: "household-1", isServerAdmin: false },
      zipBytes
    );

    const createdId = mockCreateRecipeWithRefs.mock.calls[0]![0];

    expect(mockRateRecipe).toHaveBeenCalledWith("user-1", createdId, 4);
    expect(mockAddFavorite).toHaveBeenCalledWith("user-1", createdId);
  });

  it("files the created recipe into the cookbooks the archive names", async () => {
    mockCreateCookbook.mockImplementation(async ({ title }: { title: string }) => ({
      id: `cookbook-${title}`,
    }));

    const zipBytes = await buildArchiveBytes([
      {
        folderKey: FOLDER_KEY,
        json: JSON.stringify(buildArchiveRecipeJson({ cookbooks: ["Dolci", "Kerst"] })),
      },
    ]);

    await parser.importArchive(
      { userId: "user-1", householdId: "household-1", isServerAdmin: false },
      zipBytes
    );

    const createdId = mockCreateRecipeWithRefs.mock.calls[0]![0];

    expect(mockAddRecipeToCookbook).toHaveBeenCalledWith("cookbook-Dolci", createdId);
    expect(mockAddRecipeToCookbook).toHaveBeenCalledWith("cookbook-Kerst", createdId);
  });

  it("stores its own extracted Dish Colour for an imported recipe (archive path)", async () => {
    const zipBytes = await buildArchiveBytes([
      { folderKey: FOLDER_KEY, json: JSON.stringify(buildArchiveRecipeJson()) },
    ]);

    await parser.importArchive(
      { userId: "user-1", householdId: "household-1", isServerAdmin: false },
      zipBytes
    );

    const dto = mockCreateRecipeWithRefs.mock.calls[0]![2] as Record<string, unknown>;

    expect(dto.dishColor).toBe("#0e6b3a");
  });

  it("ignores a dishColor smuggled into recipe.json — the colour never travels", async () => {
    const zipBytes = await buildArchiveBytes([
      {
        folderKey: FOLDER_KEY,
        json: JSON.stringify(buildArchiveRecipeJson({ dishColor: "#facade" })),
      },
    ]);

    const result = await parser.importArchive(
      { userId: "user-1", householdId: "household-1", isServerAdmin: false },
      zipBytes
    );

    expect(result.errors).toHaveLength(0);

    const dto = mockCreateRecipeWithRefs.mock.calls[0]![2] as Record<string, unknown>;

    expect(dto.dishColor).toBe("#0e6b3a");
  });

  it("overwrites a matching recipe instead of duplicating it", async () => {
    mockFindExistingRecipe.mockResolvedValue("existing-recipe-id");
    mockDashboardRecipe.mockResolvedValue({ id: "existing-recipe-id", name: "Archived Soup" });

    const zipBytes = await buildArchiveBytes([
      { folderKey: FOLDER_KEY, json: JSON.stringify(buildArchiveRecipeJson()) },
    ]);

    const result = await parser.importArchive(
      { userId: "user-1", householdId: "household-1", isServerAdmin: false },
      zipBytes
    );

    expect(mockUpdateRecipeWithRefs).toHaveBeenCalledWith(
      "existing-recipe-id",
      "user-1",
      expect.objectContaining({ id: "existing-recipe-id", name: "Archived Soup" })
    );
    expect(mockCreateRecipeWithRefs).not.toHaveBeenCalled();
    expect(mockRateRecipe).toHaveBeenCalledWith("user-1", "existing-recipe-id", 4);
    expect(mockAddFavorite).toHaveBeenCalledWith("user-1", "existing-recipe-id");
    expect(result.imported).toHaveLength(1);
  });

  it("reports dropped cuisine names as a note on a recipe that imported", async () => {
    const zipBytes = await buildArchiveBytes([
      { folderKey: FOLDER_KEY, json: JSON.stringify(buildArchiveRecipeJson()) },
    ]);

    const progressNotes: Array<{ file: string; note: string }> = [];
    const result = await parser.importArchive(
      { userId: "user-1", householdId: "household-1", isServerAdmin: false },
      zipBytes,
      (_c, _r, _e, note) => {
        if (note) progressNotes.push(note);
      }
    );

    expect(result.notes).toEqual([
      { file: "recipe_Archived Soup", note: "Unknown cuisines dropped: Klingon" },
    ]);
    expect(progressNotes).toEqual(result.notes);

    // The recipe itself landed — a dropped cuisine is a note about what it
    // lost, never a claim that the recipe was passed over.
    expect(result.imported).toHaveLength(1);
  });

  it("reports a failed entry as an error only, never also as a note", async () => {
    // The recipe drops cuisines (a note) and then fails to persist
    mockCreateRecipeWithRefs.mockRejectedValue(new Error("constraint violation"));

    const zipBytes = await buildArchiveBytes([
      { folderKey: FOLDER_KEY, json: JSON.stringify(buildArchiveRecipeJson()) },
    ]);

    const result = await parser.importArchive(
      { userId: "user-1", householdId: "household-1", isServerAdmin: false },
      zipBytes
    );

    expect(result.errors).toHaveLength(1);
    expect(result.notes).toHaveLength(0);
    expect(result.imported).toHaveLength(0);
  });

  it("isolates a corrupt recipe entry and imports the rest", async () => {
    const zipBytes = await buildArchiveBytes(
      [
        { folderKey: "aaaa-corrupt", json: "{ not json" },
        { folderKey: FOLDER_KEY, json: JSON.stringify(buildArchiveRecipeJson()) },
      ],
      buildManifest({ recipeCount: 2 })
    );

    const result = await parser.importArchive(
      { userId: "user-1", householdId: "household-1", isServerAdmin: false },
      zipBytes
    );

    expect(result.imported).toHaveLength(1);
    expect(result.errors).toHaveLength(1);
    expect(result.errors[0]).toMatchObject({ file: "aaaa-corrupt/recipe.json" });
  });

  it("refuses an archive from a newer major format version", async () => {
    const zipBytes = await buildArchiveBytes(
      [{ folderKey: FOLDER_KEY, json: JSON.stringify(buildArchiveRecipeJson()) }],
      buildManifest({ formatVersion: 2 })
    );

    await expect(
      parser.importArchive(
        { userId: "user-1", householdId: "household-1", isServerAdmin: false },
        zipBytes
      )
    ).rejects.toThrow(/format version 2/);
    expect(mockCreateRecipeWithRefs).not.toHaveBeenCalled();
  });

  it("refuses a newer major while the caller is still inspecting the archive", async () => {
    // The refusal has to land before an import is reported as started, or the
    // user meets it as a per-entry error inside a run that already looked
    // under way.
    const zipBytes = await buildArchiveBytes(
      [{ folderKey: FOLDER_KEY, json: JSON.stringify(buildArchiveRecipeJson()) }],
      buildManifest({ formatVersion: 2 })
    );
    const zip = await JSZip.loadAsync(new Uint8Array(zipBytes));

    await expect(parser.getArchiveInfo(zip)).rejects.toThrow(/format version 2/);
  });

  describe("on a Demo Instance", () => {
    const LINKED_VIDEO = "https://videos.example.com/clip.mp4";
    const importWithVideo = async (isServerAdmin: boolean) => {
      const zip = new JSZip();

      zip.file("manifest.json", JSON.stringify(buildManifest()));
      zip.file(
        `${FOLDER_KEY}/recipe.json`,
        JSON.stringify(
          buildArchiveRecipeJson({
            videos: [
              { video: "videos/clip.mp4", thumbnail: null, duration: 42, order: 0 },
              { video: LINKED_VIDEO, thumbnail: null, duration: 10, order: 1 },
            ],
          })
        )
      );
      zip.file(`${FOLDER_KEY}/videos/clip.mp4`, "video-bytes");
      mockServerConfig.DEMO_MODE = true;

      try {
        const result = await parser.importArchive(
          { userId: "user-1", householdId: "household-1", isServerAdmin },
          Buffer.from(await zip.generateAsync({ type: "uint8array" }))
        );

        expect(result.imported).toHaveLength(1);

        return (mockCreateRecipeWithRefs.mock.lastCall![2] as { videos: unknown[] }).videos;
      } finally {
        mockServerConfig.DEMO_MODE = false;
      }
    };

    beforeEach(() => {
      mockSaveVideoBytes.mockReset();
      mockSaveVideoBytes.mockResolvedValue({ video: "/recipes/mock/video.mp4", duration: 42 });
    });

    it("imports a member's recipes without the videos they embed, keeping linked ones", async () => {
      expect(await importWithVideo(false)).toEqual([
        { video: LINKED_VIDEO, thumbnail: null, duration: 10, order: 1 },
      ]);
      expect(mockSaveVideoBytes).not.toHaveBeenCalled();
    });

    it("keeps an admin's embedded videos", async () => {
      expect(await importWithVideo(true)).toHaveLength(2);
      expect(mockSaveVideoBytes).toHaveBeenCalledOnce();
    });
  });
});
