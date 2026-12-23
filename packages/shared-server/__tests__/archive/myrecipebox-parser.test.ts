import JSZip from "jszip";
import { beforeEach, describe, expect, it, vi } from "vitest";

// @vitest-environment node

const mockFindExistingRecipe = vi.fn();
const mockCreateResolvedRecipe = vi.fn();
const mockDashboardRecipe = vi.fn();
const mockRateRecipe = vi.fn();
const mockAddFavorite = vi.fn();
const mockSaveImageBytes = vi.fn();
const mockListCategoryNames = vi.fn();

vi.mock("@norish/config/env-config-server", () => ({
  SERVER_CONFIG: { UPLOADS_DIR: "/tmp/uploads" },
}));
vi.mock("@norish/db", async () => ({
  FullRecipeInsertSchema: (await import("@norish/shared/contracts/zod")).FullRecipeInsertSchema,
  findExistingRecipe: mockFindExistingRecipe,
  dashboardRecipe: mockDashboardRecipe,
}));
vi.mock("@norish/shared-server/ingredients/recipe-lines", () => ({
  createResolvedRecipe: mockCreateResolvedRecipe,
  updateResolvedRecipe: vi.fn(),
}));
vi.mock("@norish/shared-server/media/dish-color", () => ({
  withDishColor: async (dto: unknown) => dto,
  withDishColorForUpdate: async (dto: unknown) => dto,
}));
vi.mock("@norish/db/repositories/ratings", () => ({ rateRecipe: mockRateRecipe }));
vi.mock("@norish/db/repositories/favorites", () => ({ addFavorite: mockAddFavorite }));
vi.mock("@norish/db/repositories/list-entries", () => ({
  listEntryNames: vi.fn().mockResolvedValue([]),
  listEntryRows: vi.fn().mockResolvedValue([]),
}));
vi.mock("@norish/db/repositories/categories", () => ({
  listCategoryNamesForHousehold: mockListCategoryNames,
}));
vi.mock("@norish/db/repositories/cookbooks", () => ({
  findOwnCookbookIdByTitle: vi.fn().mockResolvedValue(null),
  createCookbook: vi.fn(),
  addRecipeToCookbook: vi.fn(),
}));
vi.mock("@norish/shared-server/config/server-config-loader", () => ({
  getUnits: vi.fn().mockResolvedValue({}),
}));
vi.mock("@norish/shared-server/media/storage", () => ({
  saveImageBytes: mockSaveImageBytes,
  saveStepImageBytes: vi.fn(),
  saveVideoBytes: vi.fn(),
}));

const { ArchiveFormat, getArchiveInfo, importArchive } =
  await import("@norish/shared-server/archive/parser");
const { parseMyRecipeBoxDurationToMinutes } =
  await import("@norish/shared-server/archive/myrecipebox-parser");

function makeArchive(chunks: Record<string, unknown>, files: Record<string, string | Buffer> = {}) {
  const zip = new JSZip();

  for (const [name, data] of Object.entries(chunks)) {
    zip.file(name, JSON.stringify(data));
  }

  for (const [name, data] of Object.entries(files)) {
    zip.file(name, data);
  }

  return zip;
}

const importer = { userId: "user-1", householdId: "house-1", isServerAdmin: false };

/** The DTO one recipe is stored as. */
async function importOne(recipe: object, files?: Record<string, Buffer>) {
  const result = await importArchive(
    importer,
    makeArchive({ "recipes_0.json": [{ title: "One", ...recipe }] }, files)
  );

  expect(result.errors).toEqual([]);

  return mockCreateResolvedRecipe.mock.calls[0]?.[2];
}

describe("MyRecipeBox parser", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockFindExistingRecipe.mockResolvedValue(null);
    mockListCategoryNames.mockResolvedValue(["Plat", "Dessert", "Entrée"]);
    mockCreateResolvedRecipe.mockImplementation(async (recipeId: string) => ({
      recipeId,
      status: "inserted",
    }));
    mockDashboardRecipe.mockImplementation(async (id: string) => ({ id }));
    mockSaveImageBytes.mockImplementation(
      async (_bytes: Buffer, recipeId: string) => `/recipes/${recipeId}/photo.webp`
    );
  });

  describe("getArchiveInfo", () => {
    it("detects MyRecipeBox archives and counts across numbered recipe chunks", async () => {
      const zip = makeArchive({
        "recipes_0.json": [{ title: "First" }, { title: "Second" }],
        "recipes_1.json": [{ title: "Third" }],
        "categories.json": [{ title: "Plat", uuid: "cat-1" }],
      });

      expect(await getArchiveInfo(zip)).toEqual({
        format: ArchiveFormat.MYRECIPEBOX,
        count: 3,
      });
    });

    it("detects a MyRecipeBox archive wrapped in a single root folder", async () => {
      const zip = new JSZip();

      zip.file("backup/recipes_0.json", JSON.stringify([{ title: "Wrapped" }]));

      expect(await getArchiveInfo(zip)).toEqual({
        format: ArchiveFormat.MYRECIPEBOX,
        count: 1,
      });
    });

    it("returns UNKNOWN when recipes_0.json is not an array of recipe objects", async () => {
      const zip = makeArchive({
        "recipes_0.json": { recipes: [{ title: "Wrong shape" }] },
      });

      expect((await getArchiveInfo(zip)).format).toBe(ArchiveFormat.UNKNOWN);
    });
  });

  it("counts unreadable entries and chunks as the import reports them", async () => {
    const zip = makeArchive(
      { "recipes_0.json": [null, { title: "Good" }, 7], "recipes_1.json": {} },
      { "recipes_2.json": '[{"title": "Cut o' }
    );

    expect(await getArchiveInfo(zip)).toEqual({ format: ArchiveFormat.MYRECIPEBOX, count: 5 });

    const result = await importArchive(importer, zip);

    expect(result.imported).toHaveLength(1);
    expect(result.errors).toHaveLength(4);
  });

  describe("parseMyRecipeBoxDurationToMinutes", () => {
    it("parses bare minutes, compact hours+minutes, and human durations", () => {
      expect(parseMyRecipeBoxDurationToMinutes("20")).toBe(20);
      expect(parseMyRecipeBoxDurationToMinutes("~40")).toBe(40);
      expect(parseMyRecipeBoxDurationToMinutes("1h30")).toBe(90);
      expect(parseMyRecipeBoxDurationToMinutes("1 h 10")).toBe(70);
      expect(parseMyRecipeBoxDurationToMinutes("15 minutes")).toBe(15);
      expect(parseMyRecipeBoxDurationToMinutes("5-10 minutes")).toBe(10);
      expect(parseMyRecipeBoxDurationToMinutes("pas longtemps")).toBeUndefined();
      expect(parseMyRecipeBoxDurationToMinutes("0")).toBeUndefined();
    });
  });

  describe("importArchive", () => {
    it("maps fields, photos, nutrition, labels, favorite, and rating", async () => {
      const zip = makeArchive(
        {
          "recipes_0.json": [
            {
              title: "Mafé Végétarien",
              description: "Un plat réconfortant.",
              preparationTime: "20",
              cookingTime: "1h30",
              totalTime: "",
              quantity: "4 à 6 personnes",
              ingredients: "Pour la sauce :\n200 g de patate douce\n1 c. à soupe d'huile",
              instructions: "Préparer les légumes.\n\nLaisser mijoter.",
              pictures: [
                "/data/user/0/fr.recettetek/files/Pictures/pic-1.png",
                "/data/user/0/fr.recettetek/files/Pictures/pic-2.png",
                "/data/user/0/fr.recettetek/files/Pictures/pic-1.png",
              ],
              url: "https://example.com/mafe",
              notes: "Très bon avec du riz.",
              cookware: "Cocotte",
              nutrition: [
                "calories : 40\u00a0kcal",
                "servingSize : 100\u00a0g",
                "",
                "calories : 86,2\u00a0kcal",
                "fat : 3,86\u202fg",
                "saturatedFat : 0,29\u202fg",
                "transFat : 0.1 g",
                "protein : 2,64\u202fg",
                "carbohydrate : 13,86\u202fg",
                "fiber : 2,15\u202fg",
                "sugar : 2,62\u202fg",
                "cholesterol : 19 mg",
                "sodium : 0,04\u202fg",
                "servingSize : 1 portion",
                "",
                "calories : 577,6\u00a0kcal",
                "servingSize : 670\u00a0g",
              ].join("\n"),
              categories: [{ title: "Plat" }, { title: "Végé" }],
              tags: [{ title: "Hiver" }],
              keywords: "Hiver, Rapide",
              favorite: true,
              rating: 4.6,
            },
          ],
        },
        {
          "pic-1.png": Buffer.from("img-1"),
          "pic-2.png": Buffer.from("img-2"),
        }
      );

      const result = await importArchive(
        { userId: "user-1", householdId: "house-1", isServerAdmin: false },
        zip
      );

      expect(result.errors).toEqual([]);
      expect(result.notes).toEqual([]);
      expect(result.imported).toHaveLength(1);

      const dto = mockCreateResolvedRecipe.mock.calls[0]?.[2];

      expect(dto).toMatchObject({
        name: "Mafé Végétarien",
        description: "Un plat réconfortant.",
        url: "https://example.com/mafe",
        servings: 4,
        prepMinutes: 20,
        cookMinutes: 90,
        totalMinutes: 110,
        notes: "Très bon avec du riz.",
        categories: ["Plat"],
        calories: 86,
        fat: "3.86",
        protein: "2.64",
        carbs: "13.86",
        nutritionExtras: {
          saturatedFat: 0.29,
          transFat: 0.1,
          fiber: 2.15,
          sugars: 2.62,
          cholesterol: 19,
          sodium: 40,
        },
      });
      expect(dto.tags.map((t: { name: string }) => t.name)).toEqual([
        "Plat",
        "Végé",
        "Hiver",
        "Rapide",
        "Cocotte",
      ]);
      expect(dto.images).toHaveLength(2);
      expect(dto.steps.map((s: { step: string }) => s.step)).toEqual([
        "Préparer les légumes.",
        "Laisser mijoter.",
      ]);
      expect(mockRateRecipe).toHaveBeenCalledWith("user-1", dto.id, 5);
      expect(mockAddFavorite).toHaveBeenCalledWith("user-1", dto.id);
    });

    it.each([
      ["a block without a serving size", "calories : 250\nfat : 3 g", 250],
      ["a serving size that opens its block", "servingSize : 1 serving\ncalories : 250", 250],
      ["per 100 g only", "calories : 86\nservingSize : 100 g", undefined],
      ["a serving of 100 g", "calories : 86\nservingSize : 1 portion (100 g)", undefined],
      [
        "a second block with some weight",
        "calories : 86\nservingSize : 100 g\n\ncalories : 577\nservingSize : 670 g",
        undefined,
      ],
      ["several servings", "calories : 900\nservingSize : 4 portions", undefined],
      ["an unlabelled second block", "calories : 86\n\ncalories : 577", undefined],
      ["all zeros", "calories : 0\nfat : 0 g\nsodium : 0 mg", undefined],
    ])("reads nutrition from %s", async (_, nutrition, calories) => {
      const dto = await importOne({ nutrition });

      expect(dto.calories).toBe(calories);
      if (calories === undefined) expect(dto).not.toHaveProperty("fat");
    });

    it("counts inactive time, tags cookware and appends the video", async () => {
      const dto = await importOne({
        preparationTime: "10",
        cookingTime: "20",
        inactiveTime: "1h",
        cookware: "Cocotte, Fouet",
        notes: "Note.",
        video: "https://example.com/video",
      });

      expect(dto.totalMinutes).toBe(90);
      expect(dto.tags).toEqual([{ name: "Cocotte" }, { name: "Fouet" }]);
      expect(dto.notes).toBe("Note.\n\nhttps://example.com/video");
    });

    it("keeps a size with a comma in one cookware tag", async () => {
      const dto = await importOne({ cookware: "moule 22,5 cm; a large pan, 24 cm\nFouet, Bol" });

      expect(dto.tags.map((t: { name: string }) => t.name)).toEqual([
        "moule 22,5 cm",
        "a large pan, 24 cm",
        "Fouet",
        "Bol",
      ]);
    });

    it.each(["ingredients", "instructions"])("reports %s that are not text", async (field) => {
      const zip = makeArchive({
        "recipes_0.json": [{ title: "Listed", [field]: ["200 g flour"] }, { title: "Plain" }],
      });

      const result = await importArchive(importer, zip);

      expect(result.imported).toHaveLength(1);
      expect(result.errors).toHaveLength(1);
    });

    it("keeps a recipe whose optional fields have odd types", async () => {
      const dto = await importOne({
        description: 5,
        preparationTime: 20,
        totalTime: {},
        rating: "4",
        favorite: "yes",
        notes: [],
        nutrition: 0,
        pictures: [null, 3],
        categories: [{ title: null }, null, { title: "Plat" }],
        tags: "none",
      });

      expect(dto).toMatchObject({ prepMinutes: 20, totalMinutes: 20, categories: ["Plat"] });
      expect(dto.tags).toEqual([{ name: "Plat" }]);
      expect(mockRateRecipe).toHaveBeenCalledWith("user-1", dto.id, 4);
    });

    it("finds photos in a folder, telling names apart by case", async () => {
      const dto = await importOne(
        { pictures: ["C:\\Pictures\\a.png", "/data/A.png"] },
        { "Pictures/a.png": Buffer.from("lower"), "Pictures/A.png": Buffer.from("upper") }
      );

      expect(dto.images).toHaveLength(2);
      expect(mockSaveImageBytes.mock.calls.map(([bytes]) => String(bytes))).toEqual([
        "lower",
        "upper",
      ]);
    });

    it("reads chunks inside a wrapper folder in numeric order", async () => {
      const zip = makeArchive({
        "backup/recipes_10.json": [{ title: "Eleventh" }],
        "backup/recipes_2.json": [{ title: "Third" }],
      });

      await importArchive(importer, zip);

      expect(mockCreateResolvedRecipe.mock.calls.map((c) => c[2].name)).toEqual([
        "Third",
        "Eleventh",
      ]);
    });

    it("ignores non-URL source text, unparseable nutrition, and missing lists on overwrite", async () => {
      const zip = makeArchive({
        "recipes_0.json": [
          {
            title: "Far Breton",
            url: "Grand-mère",
            nutrition: "Très beurre",
            preparationTime: "pas longtemps",
            cookingTime: "jusqu'à ce qu'il soit cuit",
            pictures: ["../escape.png", "/data/user/0/fr.recettetek/files/Pictures/missing.png"],
          },
        ],
      });

      const result = await importArchive(
        { userId: "user-1", householdId: "house-1", isServerAdmin: false },
        zip
      );

      expect(result.errors).toEqual([]);
      const dto = mockCreateResolvedRecipe.mock.calls[0]?.[2];

      expect(dto.url).toBeUndefined();
      expect(dto.prepMinutes).toBeUndefined();
      expect(dto.cookMinutes).toBeUndefined();
      expect(dto.totalMinutes).toBeUndefined();
      expect(dto.calories).toBeUndefined();
      expect(dto.nutritionExtras).toBeUndefined();
      expect(dto.tags).toBeUndefined();
      expect(dto.categories).toBeUndefined();
      expect(dto.images).toEqual([]);
      expect(mockRateRecipe).not.toHaveBeenCalled();
      expect(mockAddFavorite).not.toHaveBeenCalled();
    });

    it("caps gallery photos at 10 and reports dropped count as a note", async () => {
      const pictures = Array.from(
        { length: 12 },
        (_, i) => `/data/user/0/fr.recettetek/files/Pictures/p${i}.png`
      );
      const files = Object.fromEntries(
        Array.from({ length: 12 }, (_, i) => [`p${i}.png`, Buffer.from(`img-${i}`)])
      );
      const zip = makeArchive({ "recipes_0.json": [{ title: "Many Photos", pictures }] }, files);

      const result = await importArchive(
        { userId: "user-1", householdId: "house-1", isServerAdmin: false },
        zip
      );

      expect(result.errors).toEqual([]);
      expect(mockCreateResolvedRecipe.mock.calls[0]?.[2].images).toHaveLength(10);
      expect(result.notes).toEqual([
        { file: "recipe_Many Photos", note: "Photos beyond the first 10 dropped: 2" },
      ]);
    });

    it("reads recipes across chunks in numeric order and keeps going past invalid entries", async () => {
      const chunks: Record<string, unknown> = {
        "recipes_0.json": [{ title: "First" }, { noTitle: true }],
        "recipes_2.json": [{ title: "Third" }],
        "recipes_10.json": [{ title: "Eleventh" }],
      };
      const zip = makeArchive(chunks);

      const result = await importArchive(
        { userId: "user-1", householdId: "house-1", isServerAdmin: false },
        zip
      );

      expect(result.imported).toHaveLength(3);
      expect(result.errors).toHaveLength(1);
      expect(result.errors[0]?.file).toBe("recipes_0.json[1]");
      expect(mockCreateResolvedRecipe.mock.calls.map((c) => c[2].name)).toEqual([
        "First",
        "Third",
        "Eleventh",
      ]);
    });
  });
});
