import type { Job } from "bullmq";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type {
  CookbookImportJobData,
  CookbookImportJobResult,
} from "@norish/queue/contracts/job-types";
import { registerQueueApiHandlers } from "@norish/queue/api-handlers";

import { processCookbookImportJob } from "../../src/cookbook-import/worker";

const mocks = vi.hoisted(() => ({
  loadCookbookSession: vi.fn(),
  readCookbookSectionText: vi.fn(),
  readCookbookMediaBytes: vi.fn(),
  deleteCookbookSession: vi.fn(),
  saveImageBytes: vi.fn(),
  saveCookbookImageBytes: vi.fn(),
  createImportedRecipe: vi.fn(),
  listCategoryNamesForHousehold: vi.fn(),
  findOwnCookbookIdByTitle: vi.fn(),
  createCookbook: vi.fn(),
  updateCookbook: vi.fn(),
  addRecipesToCookbook: vi.fn(),
  publishProgress: vi.fn(),
  publishCookbook: vi.fn(),
  publishImported: vi.fn(),
  announceUsableRecipe: vi.fn(),
}));

vi.mock("@norish/shared-server/cookbook-import/index", () => ({
  loadCookbookSession: mocks.loadCookbookSession,
  readCookbookSectionText: mocks.readCookbookSectionText,
  readCookbookMediaBytes: mocks.readCookbookMediaBytes,
  deleteCookbookSession: mocks.deleteCookbookSession,
}));

vi.mock("@norish/shared-server/media/storage", () => ({
  saveImageBytes: mocks.saveImageBytes,
  saveCookbookImageBytes: mocks.saveCookbookImageBytes,
}));

vi.mock("@norish/shared-server/recipes/imported-recipe", () => ({
  createImportedRecipe: mocks.createImportedRecipe,
}));

vi.mock("@norish/db", () => ({
  dashboardRecipe: vi.fn().mockResolvedValue({ id: "r1", name: "Carbonara" }),
}));

vi.mock("@norish/db/repositories/categories", () => ({
  listCategoryNamesForHousehold: mocks.listCategoryNamesForHousehold,
}));

vi.mock("@norish/db/repositories/cookbooks", () => ({
  findOwnCookbookIdByTitle: mocks.findOwnCookbookIdByTitle,
  createCookbook: mocks.createCookbook,
  updateCookbook: mocks.updateCookbook,
  addRecipesToCookbook: mocks.addRecipesToCookbook,
}));

vi.mock("@norish/shared-server/realtime/audience", () => ({
  accountAudience: vi.fn().mockResolvedValue({ userIds: ["u1"] }),
  cookbookAudience: vi.fn().mockResolvedValue({ userIds: ["u1"] }),
  acrossShares: vi.fn().mockResolvedValue({ userIds: ["u1"] }),
}));

vi.mock("@norish/shared-server/realtime/cookbook-import", () => ({
  cookbookImport: { publish: mocks.publishProgress },
}));

vi.mock("@norish/shared-server/realtime/cookbooks", () => ({
  cookbooks: { publish: mocks.publishCookbook },
}));

vi.mock("../../src/announce-import", () => ({
  publishImported: mocks.publishImported,
}));

vi.mock("../../src/enrichment/announce", () => ({
  announceUsableRecipe: mocks.announceUsableRecipe,
}));

vi.mock("../../src/importer-household", () => ({
  importerHouseholdId: vi.fn().mockResolvedValue("hh-1"),
}));

vi.mock("../../src/job-steps", () => ({
  reportStep: vi.fn().mockResolvedValue(undefined),
  completeStep: vi.fn().mockResolvedValue(undefined),
}));

describe("processCookbookImportJob", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.listCategoryNamesForHousehold.mockResolvedValue(["Pasta", "Main Course"]);
    mocks.loadCookbookSession.mockResolvedValue({
      sessionId: "sess-1",
      userId: "u1",
      fileName: "pasta.epub",
      format: "epub",
      title: "Perfect Pasta",
      author: "Chef A",
      coverFile: "media/cover.jpg",
      createdAt: Date.now(),
      scannedPages: [],
      excludedOrnaments: 0,
      sections: [
        {
          id: "unit_0001",
          index: 1,
          title: "Carbonara",
          kind: "recipe",
          charCount: 300,
          imageCount: 1,
          page: 12,
          selectedByDefault: true,
          snippet: "Spaghetti...",
          sourceRef: "ch1.xhtml",
          imageFiles: ["media/img_0001.jpg"],
          textFile: "sections/unit_0001.txt",
        },
      ],
    });
    mocks.readCookbookSectionText.mockResolvedValue("Carbonara ingredients and steps");
    mocks.readCookbookMediaBytes.mockResolvedValue(Buffer.from("jpg-bytes"));
    mocks.saveImageBytes.mockResolvedValue("/recipes/r1/dish.jpg");
    mocks.saveCookbookImageBytes.mockResolvedValue("/cookbooks/cb1/cover.jpg");
    mocks.createImportedRecipe.mockResolvedValue({ recipeId: "r1", created: true });
    mocks.findOwnCookbookIdByTitle.mockResolvedValue(null);
    mocks.createCookbook.mockResolvedValue({ id: "cb1", title: "Perfect Pasta", version: 1 });
    mocks.updateCookbook.mockResolvedValue({ stale: false, value: { id: "cb1" } });
    mocks.addRecipesToCookbook.mockResolvedValue(undefined);
    mocks.deleteCookbookSession.mockResolvedValue(undefined);

    registerQueueApiHandlers({
      extractRecipeWithAI: vi.fn().mockResolvedValue({
        name: "Carbonara",
        systemUsed: "metric",
        recipeIngredients: [
          { amount: 400, unit: "g", order: 0, ingredientName: "spaghetti", ingredientId: null },
        ],
        steps: [{ step: "Cook pasta.", order: 0, systemUsed: "metric" }],
        tags: [],
        categories: ["Pasta"],
        images: [],
      }),
    });
  });

  it("extracts selected recipes, saves photos, creates cookbook with cover, files recipes, and cleans up session", async () => {
    const fakeJob = {
      id: "job-1",
      data: {
        sessionId: "sess-1",
        userId: "u1",
        selectedSectionIds: ["unit_0001"],
        cookbookTitle: "Perfect Pasta",
        createCookbook: true,
      },
    } as unknown as Job<CookbookImportJobData, CookbookImportJobResult>;

    const result = await processCookbookImportJob(fakeJob);

    expect(result).toEqual({
      recipeIds: ["r1"],
      cookbookId: "cb1",
      imported: 1,
      skipped: 0,
      failed: 0,
    });
    expect(mocks.saveImageBytes).toHaveBeenCalledOnce();
    expect(mocks.createCookbook).toHaveBeenCalledWith({ userId: "u1", title: "Perfect Pasta" });
    expect(mocks.saveCookbookImageBytes).toHaveBeenCalledOnce();
    expect(mocks.updateCookbook).toHaveBeenCalledWith(
      "cb1",
      { title: "Perfect Pasta", image: "/cookbooks/cb1/cover.jpg" },
      1
    );
    expect(mocks.addRecipesToCookbook).toHaveBeenCalledWith("cb1", ["r1"]);
    expect(mocks.deleteCookbookSession).toHaveBeenCalledWith("sess-1");
    expect(mocks.publishProgress).toHaveBeenCalled();
  });
});
