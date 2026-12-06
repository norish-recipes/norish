import { gzipSync } from "node:zlib";
import JSZip from "jszip";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

// @vitest-environment node

const mockFindExistingRecipe = vi.fn();
const mockCreateRecipeWithRefs = vi.fn();
const mockUpdateRecipeWithRefs = vi.fn();
const mockDashboardRecipe = vi.fn();
const mockFindOwnCookbookIdByTitle = vi.fn();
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

vi.mock("@norish/config/env-config-server", () => ({
  SERVER_CONFIG: { UPLOADS_DIR: "/tmp/uploads" },
}));

vi.mock("@norish/db", async () => ({
  findExistingRecipe: mockFindExistingRecipe,
  dashboardRecipe: mockDashboardRecipe,
  FullRecipeInsertSchema: (await import("@norish/shared/contracts/zod")).FullRecipeInsertSchema,
}));

vi.mock("@norish/shared-server/ingredients/recipe-lines", () => ({
  createResolvedRecipe: vi.fn((id: string, userId: unknown, payload: object) =>
    mockCreateRecipeWithRefs(id, userId, payload)
  ),
  updateResolvedRecipe: vi.fn((id: string, userId: unknown, payload: object) =>
    mockUpdateRecipeWithRefs(id, userId, payload)
  ),
}));

vi.mock("@norish/db/repositories/ratings", () => ({ rateRecipe: vi.fn() }));
vi.mock("@norish/db/repositories/favorites", () => ({ addFavorite: vi.fn() }));
vi.mock("@norish/db/repositories/list-entries", () => ({
  listEntryNames: vi.fn().mockResolvedValue([]),
  listEntryRows: vi.fn().mockResolvedValue([]),
}));
vi.mock("@norish/db/repositories/categories", () => ({
  listCategoryNamesForHousehold: vi.fn().mockResolvedValue([]),
}));
vi.mock("@norish/db/repositories/cookbooks", () => ({
  findOwnCookbookIdByTitle: mockFindOwnCookbookIdByTitle,
  createCookbook: mockCreateCookbook,
  addRecipeToCookbook: mockAddRecipeToCookbook,
}));
vi.mock("@norish/shared-server/config/server-config-loader", () => ({
  getUnits: vi.fn().mockResolvedValue({}),
}));
vi.mock("@norish/shared-server/media/storage", () => ({
  saveImageBytes: vi.fn(),
  saveStepImageBytes: vi.fn(),
  saveVideoBytes: vi.fn(),
}));

let nextId = 0;

function item(name: string, url: string | undefined, extra: Record<string, unknown> = {}) {
  const id = `recipe-${++nextId}`;

  return {
    dto: { id, name, url, recipeIngredients: [], steps: [], tags: [], images: [], videos: [] },
    fileName: `recipe_${name}`,
    ...extra,
  };
}

async function* itemsOf(items: unknown[]) {
  for (const entry of items) yield entry;
}

async function runLoop(items: unknown[]) {
  return parser.importRecipeItems(itemsOf(items) as never, "user-1", "household-1");
}

let parser: typeof import("@norish/shared-server/archive/parser");

// Loaded once, in a hook: the parser's import graph is heavy, and loaded
// inside a test it spent that test's 5 s budget on a busy machine.
beforeAll(async () => {
  parser = await import("@norish/shared-server/archive/parser");
});

describe("the archive import loop", () => {
  beforeEach(() => {
    mockFindExistingRecipe.mockResolvedValue(null);
    mockCreateRecipeWithRefs.mockImplementation(async (recipeId: string) => ({
      status: "inserted",
      recipeId,
    }));
    mockUpdateRecipeWithRefs.mockResolvedValue({ status: "applied" });
    mockDashboardRecipe.mockImplementation(async (recipeId: string) => ({ id: recipeId }));
    mockFindOwnCookbookIdByTitle.mockResolvedValue(null);
    mockCreateCookbook.mockImplementation(async ({ title }: { title: string }) => ({
      id: `cookbook-${title}`,
    }));
  });

  describe("matching", () => {
    it("never matches a recipe it wrote this run by name, inserted or overwritten", async () => {
      const first = item("Tiramisù", undefined);

      mockFindExistingRecipe
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce("existing-1")
        .mockResolvedValueOnce(null);

      await runLoop([first, item("Tiramisù", undefined), item("Tiramisù", undefined)]);

      // The lookup itself leaves them out of its name match (ADR-0022).
      expect(mockFindExistingRecipe.mock.calls.map((call) => call[3])).toEqual([
        [],
        [first.dto.id],
        [first.dto.id, "existing-1"],
      ]);
    });

    it("collapses an exact copy (same URL twice) into one recipe", async () => {
      const first = item("Pollo al curry", "https://a.example/curry");
      const copy = item("Pollo al curry", "https://a.example/curry");

      mockFindExistingRecipe.mockResolvedValueOnce(null).mockResolvedValueOnce(first.dto.id);

      await runLoop([first, copy]);

      expect(mockCreateRecipeWithRefs).toHaveBeenCalledTimes(1);
      expect(mockUpdateRecipeWithRefs).toHaveBeenCalledWith(
        first.dto.id,
        "user-1",
        expect.objectContaining({ name: "Pollo al curry" })
      );
    });

    it("still overwrites a same-named recipe that was there before the run", async () => {
      mockFindExistingRecipe.mockResolvedValue("existing-1");

      await runLoop([item("Tiramisù", undefined)]);

      expect(mockUpdateRecipeWithRefs).toHaveBeenCalledWith(
        "existing-1",
        "user-1",
        expect.objectContaining({ name: "Tiramisù" })
      );
      expect(mockCreateRecipeWithRefs).not.toHaveBeenCalled();
    });
  });

  describe("the enrichment hand-off", () => {
    it("reports each recipe it inserted as it lands, and none it overwrote", async () => {
      const fresh = item("Risotto", undefined);
      const onProgress = vi.fn();

      mockFindExistingRecipe.mockResolvedValueOnce("existing-1").mockResolvedValueOnce(null);

      await parser.importRecipeItems(
        itemsOf([item("Tiramisù", "https://a.example/t"), fresh]) as never,
        "user-1",
        "household-1",
        onProgress
      );

      expect(onProgress.mock.calls.map((call) => call[4]?.inserted)).toEqual([
        undefined,
        { status: "inserted", recipeId: fresh.dto.id },
      ]);
    });
  });

  describe("cookbook filing", () => {
    it("files into the importer's own same-titled cookbook, whatever its case", async () => {
      mockFindOwnCookbookIdByTitle.mockResolvedValue("dolci-id");

      const recipe = item("Tiramisù", undefined, { cookbooks: ["  dolci "] });

      await runLoop([recipe]);

      expect(mockFindOwnCookbookIdByTitle).toHaveBeenCalledWith("user-1", "dolci");
      expect(mockCreateCookbook).not.toHaveBeenCalled();
      expect(mockAddRecipeToCookbook).toHaveBeenCalledWith("dolci-id", recipe.dto.id);
    });

    it("makes a missing cookbook once and reuses it for the rest of the run", async () => {
      const first = item("Tiramisù", undefined, { cookbooks: ["Kerst"] });
      const second = item("Panettone", undefined, { cookbooks: ["kerst"] });

      await runLoop([first, second]);

      expect(mockFindOwnCookbookIdByTitle).toHaveBeenCalledTimes(1);
      expect(mockCreateCookbook).toHaveBeenCalledTimes(1);
      expect(mockCreateCookbook).toHaveBeenCalledWith({ userId: "user-1", title: "Kerst" });
      expect(mockAddRecipeToCookbook).toHaveBeenCalledWith("cookbook-Kerst", first.dto.id);
      expect(mockAddRecipeToCookbook).toHaveBeenCalledWith("cookbook-Kerst", second.dto.id);
    });

    it("reports each filing as the recipe lands, naming the cookbook it had to make", async () => {
      const first = item("Tiramisù", undefined, { cookbooks: ["Kerst"] });
      const second = item("Panettone", undefined, { cookbooks: ["Kerst"] });
      const onProgress = vi.fn();

      await parser.importRecipeItems(
        itemsOf([first, second]) as never,
        "user-1",
        "household-1",
        onProgress
      );

      expect(onProgress.mock.calls.map((call) => call[4]?.cookbooks)).toEqual([
        [{ cookbookId: "cookbook-Kerst", created: { id: "cookbook-Kerst" } }],
        [{ cookbookId: "cookbook-Kerst", created: undefined }],
      ]);
    });

    it("files an overwritten recipe too", async () => {
      mockFindExistingRecipe.mockResolvedValue("existing-1");

      await runLoop([item("Tiramisù", "https://a.example/t", { cookbooks: ["Dolci"] })]);

      expect(mockAddRecipeToCookbook).toHaveBeenCalledWith("cookbook-Dolci", "existing-1");
    });

    it("never fails the import when filing fails", async () => {
      mockAddRecipeToCookbook.mockRejectedValueOnce(new Error("boom"));

      const result = await runLoop([item("Tiramisù", undefined, { cookbooks: ["Dolci"] })]);

      expect(result.imported).toHaveLength(1);
      expect(result.errors).toHaveLength(0);
    });
  });

  describe("a malformed recipe mid-archive", () => {
    const names = ["Soup", "Bad", "Stew"];

    async function tandoor() {
      const zip = new JSZip();

      for (const name of names) {
        const nested = new JSZip();

        if (name !== "Bad") nested.file("recipe.json", JSON.stringify({ name, steps: [] }));
        else nested.file("notes.txt", "no recipe here");
        zip.file(`${name}.zip`, await nested.generateAsync({ type: "nodebuffer" }));
      }

      return zip;
    }

    function paprika() {
      const zip = new JSZip();

      for (const name of names) {
        zip.file(
          `${name}.paprikarecipe`,
          name === "Bad" ? Buffer.from("not gzip") : gzipSync(JSON.stringify({ name }))
        );
      }

      return zip;
    }

    function mela() {
      const zip = new JSZip();

      for (const name of names) {
        zip.file(
          `${name}.melarecipe`,
          name === "Bad" ? "not json{" : JSON.stringify({ title: name })
        );
      }

      return zip;
    }

    it.each([
      ["Tandoor", tandoor],
      ["Paprika", paprika],
      ["Mela", mela],
    ])("imports the rest of a %s archive and counts the bad one", async (_format, build) => {
      const zip = await build();
      const result = await parser.importArchive(
        { userId: "user-1", householdId: "household-1", isServerAdmin: false },
        await zip.generateAsync({ type: "nodebuffer" })
      );

      expect(result.imported).toHaveLength(2);
      expect(result.errors).toEqual([
        { file: expect.stringContaining("Bad"), error: expect.any(String) },
      ]);
    });
  });
});
