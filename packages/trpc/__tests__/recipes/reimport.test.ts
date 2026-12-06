// @vitest-environment node
/**
 * Reimport: a recipe imported from a link, queued to be imported again from
 * it and written over in place. Only who may edit the recipe may ask, only a
 * recipe with a link can be, and one reimport per recipe runs at a time.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

import { DEMO_IMPORT_PROCEDURES } from "@norish/shared-server/demo-mode";

import { recipesRouter } from "../../src/routers/recipes";
import { isVideoParsingEnabled } from "../mocks/config";
import { resetHouseholdSharesMocks } from "../mocks/household-shares";
import { isAIEnabled, policy, resetPermissionsMocks } from "../mocks/permissions";
import { everyRecipeIn, getRecipeFull } from "../mocks/recipes-repository";
import { createMockAuthedContext, createMockFullRecipe, createMockUser } from "./test-utils";

const mocked = vi.hoisted(() => ({ addImportJob: vi.fn() }));

vi.mock("@norish/queue", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@norish/queue")>()),
  addImportJob: mocked.addImportJob,
}));
vi.mock("@norish/queue/registry", () => ({
  getQueues: vi.fn(() => ({ recipeImport: { name: "recipe-import" } })),
}));
vi.mock("@norish/db/repositories/household-shares", () => import("../mocks/household-shares"));
vi.mock("@norish/db", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@norish/db")>()),
  getRecipeFull: (await import("../mocks/recipes-repository")).getRecipeFull,
  getRecipeHouseholdIds: (await import("../mocks/recipes-repository")).getRecipeHouseholdIds,
}));
vi.mock("@norish/auth/permissions", () => import("../mocks/permissions"));
vi.mock("@norish/shared-server/realtime/recipes", () => import("../mocks/realtime/recipes"));
vi.mock("@norish/shared-server/config/server-config-loader", () => import("../mocks/config"));

const id = "55555555-5555-4555-8555-555555555555";
const URL = "https://example.com/katsudon";

describe("reimport", () => {
  const ctx = createMockAuthedContext(createMockUser());
  const reimport = (input: { recipeId: string; forceAI?: boolean } = { recipeId: id }) =>
    recipesRouter.createCaller({ ...ctx, connectionId: null, operationId: null }).reimport(input);

  beforeEach(() => {
    vi.clearAllMocks();
    resetPermissionsMocks();
    resetHouseholdSharesMocks();
    everyRecipeIn(ctx.householdId);
    isVideoParsingEnabled.mockResolvedValue(true);
    getRecipeFull.mockResolvedValue(createMockFullRecipe({ id, url: URL }));
    mocked.addImportJob.mockResolvedValue({ status: "queued", job: { id: "job-1" } });
  });

  it("queues an import of the recipe's link that writes over it", async () => {
    await expect(reimport({ recipeId: id, forceAI: true })).resolves.toEqual({ status: "queued" });

    expect(mocked.addImportJob).toHaveBeenCalledTimes(1);

    const [, data] = mocked.addImportJob.mock.calls[0]!;

    expect(data).toMatchObject({
      url: URL,
      userId: ctx.user.id,
      householdId: ctx.householdId,
      forceAI: true,
      reimportOf: id,
    });
    // Parsed under a fresh id, so its media land apart until the write moves them in.
    expect(data.recipeId).not.toBe(id);
  });

  it("answers NOT_FOUND for a recipe that does not exist", async () => {
    getRecipeFull.mockResolvedValue(null);

    await expect(reimport()).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect(mocked.addImportJob).not.toHaveBeenCalled();
  });

  it("refuses a reader who may view the recipe but not edit it", async () => {
    Object.assign(policy, { view: "everyone", edit: "household" });
    everyRecipeIn("another-household");

    await expect(reimport()).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(mocked.addImportJob).not.toHaveBeenCalled();
  });

  it("refuses a recipe that was not imported from a link", async () => {
    getRecipeFull.mockResolvedValue(createMockFullRecipe({ id, url: null }));

    await expect(reimport()).rejects.toMatchObject({ code: "PRECONDITION_FAILED" });
    expect(mocked.addImportJob).not.toHaveBeenCalled();
  });

  it("refuses a video link when AI is off, as an import does", async () => {
    getRecipeFull.mockResolvedValue(
      createMockFullRecipe({ id, url: "https://www.youtube.com/watch?v=abc123" })
    );
    isAIEnabled.mockResolvedValue(false);

    await expect(reimport()).rejects.toMatchObject({ code: "PRECONDITION_FAILED" });
    expect(mocked.addImportJob).not.toHaveBeenCalled();
  });

  it("answers CONFLICT while the recipe is already being reimported", async () => {
    mocked.addImportJob.mockResolvedValue({ status: "duplicate", existingJobId: "job-0" });

    await expect(reimport()).rejects.toMatchObject({ code: "CONFLICT" });
  });

  it("counts against a Demo Instance's import window", () => {
    expect(DEMO_IMPORT_PROCEDURES).toContain("recipes.reimport");
  });
});
