import { readFileSync } from "node:fs";
import { Readable } from "node:stream";
import JSZip from "jszip";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { FullRecipeInsertSchema } from "@norish/shared/contracts/zod";

import { buildFullRecipe, writeArchive } from "./norish-fixtures";

// @vitest-environment node

const mockSaveImageBytes = vi.fn();
const mockSaveStepImageBytes = vi.fn();
const mockSaveVideoBytes = vi.fn();

vi.mock("@norish/shared-server/media/storage", () => ({
  saveImageBytes: mockSaveImageBytes,
  saveStepImageBytes: mockSaveStepImageBytes,
  saveVideoBytes: mockSaveVideoBytes,
}));

const { extractNorishRecipes, hasOlderLines, parseNorishRecipeToDTO, readNorishManifest } =
  await import("@norish/shared-server/archive/norish-parser");
const { collectRecipeMediaRefs } = await import("@norish/shared-server/archive/norish-writer");

/**
 * The centerpiece: records → writer → zip bytes → parser → insert shapes.
 * Asserts losslessness plus the deliberate losses — unmatched cuisines
 * dropped, ids re-minted, ownership flattened to the importer (ownership
 * itself is loop semantics; here it shows as no owner data in the shape).
 */
describe("norish archive round-trip", () => {
  const MINTED_ID = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
  const ITALIAN_ID = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";

  beforeEach(() => {
    mockSaveImageBytes.mockResolvedValue(`/recipes/${MINTED_ID}/saved-image.jpg`);
    mockSaveStepImageBytes.mockResolvedValue(`/recipes/${MINTED_ID}/steps/saved-step.jpg`);
    mockSaveVideoBytes.mockResolvedValue({
      video: `/recipes/${MINTED_ID}/video-1.mp4`,
      duration: 42,
    });
  });

  async function roundTrip(
    recipe = buildFullRecipe(),
    mediaBytes: Record<string, string> = {},
    marks: { rating?: number; favorite?: boolean; cookbooks?: string[] } = {}
  ) {
    const reloaded = await writeArchive({
      records: [
        {
          recipe,
          media: collectRecipeMediaRefs(recipe)
            .filter((ref) => mediaBytes[ref.archivePath] !== undefined)
            .map((ref) => ({
              ...ref,
              source: () => Readable.from(Buffer.from(mediaBytes[ref.archivePath]!)),
            })),
          ...marks,
        },
      ],
      exporter: { name: "Mika", origin: "https://norish.example.com" },
      exportedAt: new Date("2026-08-15T12:00:00Z"),
    });

    const manifest = await readNorishManifest(reloaded);
    const entries = await extractNorishRecipes(reloaded);

    expect(entries).toHaveLength(1);

    const entry = entries[0]!;

    expect(entry.parseError).toBeUndefined();

    // The target instance only knows "Italian" — "Neapolitan" must drop
    const parsed = await parseNorishRecipeToDTO(
      entry.json,
      MINTED_ID,
      new Map([["italian", ITALIAN_ID]]),
      reloaded.folder(entry.folderKey),
      [],
      true,
      hasOlderLines(manifest)
    );

    return { manifest, entry, parsed };
  }

  it("brings this release's lines back as stored, though an older release's reading differs", async () => {
    const recipe = buildFullRecipe();
    const [spaghetti, clams] = recipe.recipeIngredients;
    const lines = [
      { ...spaghetti!, amount: 1, amountMax: null, unit: null, ingredientName: "-3 cups milk" },
      { ...clams!, amount: 1, amountMax: null, unit: null, ingredientName: "ltr Milch" },
    ];
    const { manifest, parsed } = await roundTrip({ ...recipe, recipeIngredients: lines });

    expect(hasOlderLines(manifest)).toBe(false);
    expect(
      parsed.dto.recipeIngredients.map(({ amount, amountMax, unit, ingredientName }) => ({
        amount,
        amountMax,
        unit,
        ingredientName,
      }))
    ).toEqual(
      lines.map(({ amount, amountMax, unit, ingredientName }) => ({
        amount,
        amountMax,
        unit,
        ingredientName,
      }))
    );
  });

  it("keeps a line's range, and reads a line without one as one amount", async () => {
    const recipe = buildFullRecipe();
    const [spaghetti, clams] = recipe.recipeIngredients;
    const { parsed } = await roundTrip({
      ...recipe,
      recipeIngredients: [{ ...spaghetti!, amount: 400, amountMax: 500 }, clams!],
    });

    expect(parsed.dto.recipeIngredients.map((line) => [line.amount, line.amountMax])).toEqual([
      [400, 500],
      [1, null],
    ]);
  });

  it("survives the writer → bytes → parser trip losslessly", async () => {
    const recipe = buildFullRecipe();
    const { parsed } = await roundTrip(recipe);
    const dto = parsed.dto;

    expect(dto.name).toBe(recipe.name);
    expect(dto.description).toBe(recipe.description);
    expect(dto.url).toBe(recipe.url);
    expect(dto.notes).toBe(recipe.notes);
    expect(dto.servings).toBe(recipe.servings);
    expect(dto.systemUsed).toBe(recipe.systemUsed);
    expect(dto.prepMinutes).toBe(recipe.prepMinutes);
    expect(dto.cookMinutes).toBe(recipe.cookMinutes);
    expect(dto.totalMinutes).toBe(recipe.totalMinutes);
    expect(dto.calories).toBe(recipe.calories);
    expect(dto.fat).toBe(recipe.fat);
    expect(dto.carbs).toBe(recipe.carbs);
    expect(dto.protein).toBe(recipe.protein);
    expect(dto.nutritionExtras).toEqual(recipe.nutritionExtras);
    expect(dto.originCountry).toBe(recipe.originCountry);
    expect(dto.originCountryName).toBe(recipe.originCountryName);
    expect(dto.originRegion).toBe(recipe.originRegion);
    expect(dto.provenanceNote).toBe(recipe.provenanceNote);
    expect(dto.categories).toEqual(recipe.categories);
    expect(dto.tags).toEqual([{ name: "pasta" }, { name: "seafood" }]);
    expect(dto.recipeIngredients).toEqual([
      expect.objectContaining({
        ingredientId: null,
        ingredientName: "spaghetti",
        amount: 400,
        unit: "g",
        systemUsed: "metric",
        order: 0,
      }),
      expect.objectContaining({
        ingredientId: null,
        ingredientName: "clams",
        amount: 1,
        unit: "kg",
        systemUsed: "metric",
        order: 1,
      }),
    ]);
    expect(dto.steps).toEqual([
      expect.objectContaining({
        step: "Boil the pasta",
        order: 0,
        systemUsed: "metric",
        stepIngredients: [{ ingredientOrder: 0, share: 1, order: 0 }],
      }),
      expect.objectContaining({
        step: "Steam the clams",
        order: 1,
        systemUsed: "metric",
        stepIngredients: [{ ingredientOrder: 1, share: 0.5, order: 0 }],
      }),
    ]);
  });

  it("produces a shape the canonical insert contract accepts", async () => {
    const { parsed } = await roundTrip();

    const validated = FullRecipeInsertSchema.safeParse(parsed.dto);

    expect(validated.success).toBe(true);
  });

  it("re-mints ids: the archive folder key is never reused", async () => {
    const recipe = buildFullRecipe();
    const { entry, parsed } = await roundTrip(recipe);

    expect(entry.folderKey).toBe(recipe.id);
    expect(parsed.dto.id).toBe(MINTED_ID);
    expect(parsed.dto.id).not.toBe(recipe.id);
  });

  it("drops cuisines the target vocabulary does not know and keeps the rest", async () => {
    const { parsed } = await roundTrip();

    expect(parsed.dto.cuisines).toEqual([ITALIAN_ID]);
    expect(parsed.droppedCuisines).toEqual(["Neapolitan"]);
  });

  it("carries a recipe's media through the archive and back onto the new recipe", async () => {
    const recipe = buildFullRecipe({
      images: [
        {
          id: "88888888-8888-4888-8888-888888888888",
          image: "/recipes/11111111-1111-4111-8111-111111111111/gallery-1.jpg",
          order: 0,
          generated: true,
          version: 1,
        },
        {
          id: "88888888-8888-4888-8888-888888888889",
          image: "/recipes/11111111-1111-4111-8111-111111111111/gallery-2.jpg",
          order: 1,
          generated: false,
          version: 1,
        },
      ],
      steps: [
        {
          step: "Boil the pasta",
          systemUsed: "metric",
          order: 0,
          version: 1,
          images: [
            {
              id: "aaaaaaa1-8888-4888-8888-888888888888",
              image: "/recipes/11111111-1111-4111-8111-111111111111/steps/step-1.jpg",
              order: 0,
              version: 1,
            },
          ],
          stepIngredients: [],
        },
      ],
      videos: [
        {
          id: "aaaaaaa2-8888-4888-8888-888888888888",
          video: "/recipes/11111111-1111-4111-8111-111111111111/video-1.mp4",
          thumbnail: "/recipes/11111111-1111-4111-8111-111111111111/thumb-1.jpg",
          duration: 42,
          order: 0,
          version: 1,
        },
      ],
    });

    const { parsed } = await roundTrip(recipe, {
      "images/gallery-1.jpg": "gallery-bytes",
      "images/gallery-2.jpg": "gallery-2-bytes",
      "steps/step-1.jpg": "step-bytes",
      "videos/video-1.mp4": "video-bytes",
      "videos/thumb-1.jpg": "thumb-bytes",
    });

    // The exact bytes written on export are what the importer re-saves. The
    // hero is the resolved primary — the first gallery image — so no
    // separate hero file travels.
    expect(mockSaveImageBytes).toHaveBeenCalledWith(Buffer.from("gallery-bytes"), MINTED_ID);
    expect(mockSaveStepImageBytes).toHaveBeenCalledWith(Buffer.from("step-bytes"), MINTED_ID);
    expect(mockSaveVideoBytes).toHaveBeenCalledWith(
      Buffer.from("video-bytes"),
      MINTED_ID,
      ".mp4",
      42
    );

    // and the recreated recipe points at the new instance's own paths
    expect(parsed.dto.images?.[0]?.image).toBe(`/recipes/${MINTED_ID}/saved-image.jpg`);
    // The Generated Image marking survives the round-trip; the supplied
    // photograph arrives unmarked, exactly as it left.
    expect(parsed.dto.images).toHaveLength(2);
    expect(parsed.dto.images?.[0]?.generated).toBe(true);
    expect(parsed.dto.images?.[1]?.generated).not.toBe(true);
    expect(parsed.dto.steps[0]?.images).toHaveLength(1);
    expect(parsed.dto.videos).toEqual([
      {
        video: `/recipes/${MINTED_ID}/video-1.mp4`,
        thumbnail: `/recipes/${MINTED_ID}/saved-image.jpg`,
        duration: 42,
        order: 0,
      },
    ]);
  });

  it("round-trips a recipe with no media at all", async () => {
    const { parsed } = await roundTrip(buildFullRecipe({ images: [], videos: [] }));

    expect(parsed.dto.images).toEqual([]);
    expect(parsed.dto.videos).toEqual([]);
    expect(mockSaveImageBytes).not.toHaveBeenCalled();
    expect(FullRecipeInsertSchema.safeParse(parsed.dto).success).toBe(true);
  });

  it("carries the exporter's marks through as import extras for the importing user", async () => {
    const { parsed } = await roundTrip(buildFullRecipe(), {}, { rating: 5, favorite: true });

    expect(parsed.importedRating).toBe(5);
    expect(parsed.importedFavorite).toBe(true);
  });

  it("survives a recipe the exporter never marked", async () => {
    const { parsed } = await roundTrip();

    expect(parsed.importedRating).toBeUndefined();
    expect(parsed.importedFavorite).toBeUndefined();
    expect(parsed.cookbooks).toEqual([]);
  });

  it("carries the cookbook titles through for the importer to file under", async () => {
    const { parsed } = await roundTrip(buildFullRecipe(), {}, { cookbooks: ["Dolci", "Kerst"] });

    expect(parsed.cookbooks).toEqual(["Dolci", "Kerst"]);
    // A title is something to file under, never recipe data.
    expect(parsed.dto).not.toHaveProperty("cookbooks");
  });

  it("keeps attribution out of the imported recipe", async () => {
    const recipe = buildFullRecipe();
    const { entry, parsed } = await roundTrip(recipe);

    // The archive carries the display name...
    expect((entry.json as { authorName?: string }).authorName).toBe("Mika");
    // ...and the importer ignores it: ownership belongs to whoever imports
    expect(parsed.dto).not.toHaveProperty("authorName");
    expect(parsed.dto).not.toHaveProperty("author");
  });

  it("imports fine when the archive carries no author name at all", async () => {
    const { parsed } = await roundTrip(buildFullRecipe({ userId: null, author: undefined }));

    expect(parsed.dto.name).toBe("Spaghetti alle Vongole");
    expect(FullRecipeInsertSchema.safeParse(parsed.dto).success).toBe(true);
  });

  it("flattens ownership: no account data of the exporter or author survives", async () => {
    const { manifest, parsed } = await roundTrip();

    // Manifest attribution is a display name and origin, nothing more
    expect(manifest.exporter).toEqual({ name: "Mika", origin: "https://norish.example.com" });

    const dtoJson = JSON.stringify(parsed.dto);

    expect(dtoJson).not.toContain("user-1");
    expect(dtoJson).not.toContain("avatars");
    expect(parsed.dto).not.toHaveProperty("userId");
    expect(parsed.dto).not.toHaveProperty("author");
    expect(parsed.dto).not.toHaveProperty("authorName");
  });

  it("still reads an archive a 0.25 instance wrote", async () => {
    // Written by archiver 7, before the move to 8; the parser must not care.
    const archive = await JSZip.loadAsync(
      readFileSync(new URL("./fixtures/norish-archive-0.25.zip", import.meta.url))
    );
    const recipe = buildFullRecipe();
    const [entry] = await extractNorishRecipes(archive);

    expect((await readNorishManifest(archive)).exporter?.name).toBe("Mika");
    expect(entry?.parseError).toBeUndefined();

    const { dto } = await parseNorishRecipeToDTO(
      entry!.json,
      MINTED_ID,
      new Map([["italian", ITALIAN_ID]]),
      archive.folder(entry!.folderKey)
    );

    expect(dto.name).toBe(recipe.name);
    expect(dto.categories).toEqual(["Dinner"]);
    // Unset, not null, so an older archive overwriting a recipe keeps its stored extras.
    expect(dto.nutritionExtras).toBeUndefined();
    expect(dto.recipeIngredients.map((line) => line.ingredientName)).toEqual([
      "spaghetti",
      "clams",
    ]);
    expect(dto.steps.map((step) => step.step)).toEqual(["Boil the pasta", "Steam the clams"]);
  });
});
