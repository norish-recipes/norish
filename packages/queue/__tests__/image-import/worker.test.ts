// @vitest-environment node

import type { Job } from "bullmq";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { ImageImportJobData } from "@norish/queue/contracts/job-types";

const createRecipeWithRefs = vi.fn();
const dashboardRecipe = vi.fn();
const getHouseholdAllergyNames = vi.fn();
const addRecipeImages = vi.fn();
const updateRecipeDishColor = vi.fn();
const publishRecipe = vi.fn(async () => undefined);
const extractRecipeFromImages = vi.fn();
const normalizeOcrImage = vi.fn();
const saveImageBytes = vi.fn();
const deleteUnreferencedRecipeFile = vi.fn();
const dishColorForImageUrl = vi.fn();

vi.mock("@norish/db", () => ({
  addRecipeImages,
  createRecipeWithRefs,
  dashboardRecipe,
  getHouseholdAllergyNames,
  updateRecipeDishColor,
}));

vi.mock("@norish/db/repositories/categories", () => ({
  listCategoryNamesForHousehold: vi.fn().mockResolvedValue(["Breakfast", "Drinks"]),
}));
vi.mock("@norish/shared-server/media/dish-color", () => ({
  dishColorForImageUrl,
}));

// The audience reads each row's household and the account's at publish time.
vi.mock("@norish/db/repositories/households", () => ({
  getHouseholdIdForUser: vi.fn().mockResolvedValue("household-1"),
}));
vi.mock("@norish/db/repositories/recipes", () => ({
  getRecipeHouseholdIds: vi.fn(
    async (ids: string[]) => new Map(ids.map((id) => [id, "household-1"]))
  ),
}));
vi.mock("@norish/db/repositories/cookbooks", () => ({ getCookbookRow: vi.fn() }));
vi.mock("@norish/shared-server/config/server-config-loader", () => ({
  getAIConfig: vi.fn().mockResolvedValue({
    automaticEnrichment: {
      autoTagging: false,
      allergyDetection: false,
      autoCategorization: false,
      nutritionEstimation: false,
    },
  }),
  getRecipePermissionPolicy: vi.fn().mockResolvedValue({ view: "everyone" }),
}));

vi.mock("@norish/queue/api-handlers", () => ({
  requireQueueApiHandler: vi.fn(() => extractRecipeFromImages),
}));

vi.mock("@norish/shared-server/realtime/recipes", () => ({
  recipes: { publish: publishRecipe },
}));

// Resolution reads the catalogue; these tests are about the worker, not it.
vi.mock("@norish/shared-server/ingredients/recipe-lines", () => ({
  withResolvedIngredients: vi.fn(async (payload: object) => ({
    ...payload,
    ingredientResolutions: new Map(),
  })),
  createResolvedRecipe: vi.fn(async (id: string, userId: unknown, payload: object) =>
    createRecipeWithRefs(id, userId, { ...payload, ingredientResolutions: new Map() })
  ),
}));

vi.mock("@norish/shared-server/logger", () => ({
  createLogger: () => ({ info: vi.fn(), debug: vi.fn(), warn: vi.fn(), error: vi.fn() }),
}));

vi.mock("@norish/shared-server/media/storage", () => ({
  deleteUnreferencedRecipeFile,
  deleteRecipeImagesDir: vi.fn(),
  normalizeOcrImage,
  saveImageBytes,
}));

describe("processImageImportJob", () => {
  beforeEach(() => {
    extractRecipeFromImages.mockResolvedValue({
      id: "recipe-123",
      name: "Extracted Recipe",
      description: null,
      notes: null,
      url: null,
      image: null,
      servings: 2,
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
          ingredientName: "Flour",
          amount: 1,
          unit: "cup",
          systemUsed: "metric",
          order: 0,
        },
      ],
      steps: [{ step: "Mix", order: 1, systemUsed: "metric" }],
      tags: [],
      categories: [],
      images: [],
      videos: [],
    });
    createRecipeWithRefs.mockResolvedValue({ status: "inserted", recipeId: "recipe-123" });
    dashboardRecipe.mockResolvedValue({ id: "recipe-123", name: "Extracted Recipe" });
    saveImageBytes.mockResolvedValue("/recipes/recipe-123/uploaded.jpg");
    normalizeOcrImage.mockImplementation(async (buffer: Buffer, mimeType?: string) => ({
      buffer,
      mimeType: mimeType ?? "image/jpeg",
    }));
    dishColorForImageUrl.mockResolvedValue("#5a3c21");
  });

  it("passes the job recipeId through extraction and image persistence", async () => {
    const { processImageImportJob } = await import("../../src/image-import/worker");
    const updateData = vi.fn();

    await processImageImportJob({
      id: "job-1",
      attemptsMade: 0,
      opts: {},
      updateData,
      data: {
        recipeId: "recipe-123",
        userId: "user-1",
        householdId: "household-1",
        files: [
          {
            data: Buffer.from("img").toString("base64"),
            mimeType: "image/jpeg",
            filename: "recipe.jpg",
          },
        ],
      },
    } as any);

    expect(extractRecipeFromImages).toHaveBeenCalledWith("recipe-123", expect.any(Array), [
      "Breakfast",
      "Drinks",
    ]);
    expect(createRecipeWithRefs).toHaveBeenCalledWith(
      "recipe-123",
      "user-1",
      expect.objectContaining({ id: "recipe-123", name: "Extracted Recipe" })
    );
    expect(saveImageBytes).toHaveBeenCalledWith(expect.any(Buffer), "recipe-123");
    expect(addRecipeImages).toHaveBeenCalledWith("recipe-123", [
      { image: "/recipes/recipe-123/uploaded.jpg", order: 0 },
    ]);
    // The finished job is retained without the uploaded images.
    expect(updateData).toHaveBeenCalledWith(
      expect.objectContaining({
        files: [{ data: "", mimeType: "image/jpeg", filename: "recipe.jpg" }],
      })
    );
  });

  it("removes the saved photo when its row cannot be saved, the recipe gone meanwhile", async () => {
    const { processImageImportJob } = await import("../../src/image-import/worker");

    addRecipeImages.mockRejectedValueOnce(new Error("violates foreign key constraint"));
    await processImageImportJob({
      id: "job-1",
      attemptsMade: 0,
      opts: {},
      updateData: vi.fn(),
      data: {
        recipeId: "recipe-123",
        userId: "user-1",
        householdId: "household-1",
        files: [{ data: "aW1n", mimeType: "image/jpeg", filename: "recipe.jpg" }],
      },
    } as never);

    expect(deleteUnreferencedRecipeFile).toHaveBeenCalledWith(
      "/recipes/recipe-123/uploaded.jpg",
      "recipe-123"
    );
  });

  it("stores the Dish Colour extracted from the saved image (vision path)", async () => {
    const { processImageImportJob } = await import("../../src/image-import/worker");

    await processImageImportJob({
      id: "job-2",
      attemptsMade: 0,
      opts: {},
      updateData: vi.fn(),
      data: {
        recipeId: "recipe-123",
        userId: "user-1",
        householdId: "household-1",
        files: [
          {
            data: Buffer.from("img").toString("base64"),
            mimeType: "image/jpeg",
            filename: "recipe.jpg",
          },
        ],
      },
    } as unknown as Job<ImageImportJobData>);

    expect(dishColorForImageUrl).toHaveBeenCalledWith("/recipes/recipe-123/uploaded.jpg");
    expect(updateRecipeDishColor).toHaveBeenCalledWith("recipe-123", "#5a3c21");
  });
});
