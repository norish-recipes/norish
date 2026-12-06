// @vitest-environment node
/**
 * The URL-import store path for the Dish Colour (ADR-0023): the recipe the
 * parser produced is created with the colour extracted from the image the
 * import just stored. The extraction itself is pinned in
 * shared-server/__tests__/media/dish-color.test.ts; here the sentinel proves
 * the worker threads it into the write.
 */
import type { Job } from "bullmq";
import { UnrecoverableError } from "bullmq";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { RecipeImportJobData } from "@norish/queue/contracts/job-types";
import { readStepProgress } from "@norish/queue/job-steps";
import {
  AIConfigurationError,
  AIProviderError,
  AIResponseError,
} from "@norish/shared-server/ai/runtime/errors";
import {
  NOT_A_RECIPE_REASON,
  PRIVATE_ADDRESS_REASON,
} from "@norish/shared/contracts/realtime/recipes";
import { ErrorWithDetail } from "@norish/shared/lib/error-extensions";

const createRecipeWithRefs = vi.fn();
const dashboardRecipe = vi.fn();
const findRecipeIdByUrlForAccount = vi.fn();
const getDecryptedTokensByUserId = vi.fn();
const publishRecipe = vi.fn(async () => undefined);
const parseRecipeFromUrl = vi.fn();
const withDishColor = vi.fn();
/** Which errors read as a rate limit; the reading itself is pinned in errors.test.ts. */
const rateLimitWaitMs = vi.hoisted(() => vi.fn((_error: unknown): number | null => null));

const getHouseholdsSharedTo = vi.hoisted(() => vi.fn(async (): Promise<string[]> => []));

vi.mock("@norish/db/repositories/household-shares", () => ({ getHouseholdsSharedTo }));
vi.mock("@norish/shared-server/ai/runtime/errors", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@norish/shared-server/ai/runtime/errors")>()),
  rateLimitWaitMs,
}));

vi.mock("@norish/db", () => ({
  createRecipeWithRefs,
  dashboardRecipe,
  findRecipeIdByUrlForAccount,
}));

vi.mock("@norish/db/repositories/categories", () => ({
  listCategoryNamesForHousehold: vi.fn(async (householdId: string) =>
    householdId === "household-1" ? ["Breakfast", "Drinks"] : ["Breakfast"]
  ),
}));
vi.mock("@norish/db/repositories/site-auth-tokens", () => ({
  getDecryptedTokensByUserId,
}));

// The audience reads each row's household and the account's at publish time.
vi.mock("@norish/db/repositories/households", () => ({
  getHouseholdIdForUser: vi.fn().mockResolvedValue("household-1"),
}));
vi.mock("@norish/db/repositories/recipes", () => ({
  getRecipeHouseholdIds: vi.fn(
    async (ids: string[]) => new Map(ids.map((id) => [id, "household-1"]))
  ),
  getRecipeFull,
}));

const getRecipeFull = vi.hoisted(() => vi.fn());
const reimportRecipe = vi.hoisted(() => vi.fn());
const announceReimportedRecipe = vi.hoisted(() => vi.fn(async () => undefined));
const announcePlannedRecipesChanged = vi.hoisted(() => vi.fn());
const worker = vi.hoisted(() => ({
  onFailed: undefined as ((job: unknown, error: Error) => Promise<void>) | undefined,
}));

vi.mock("@norish/shared-server/recipes/imported-recipe", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@norish/shared-server/recipes/imported-recipe")>()),
  reimportRecipe,
}));
vi.mock("../../src/enrichment/announce", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../src/enrichment/announce")>()),
  announceReimportedRecipe,
}));
vi.mock("@norish/shared-server/realtime/calendar-items", () => ({
  announcePlannedRecipesChanged,
}));
vi.mock("../../src/create-worker", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../src/create-worker")>()),
  createWorker: vi.fn((_name: string, _process: unknown, options: typeof worker) => {
    worker.onFailed = options.onFailed;
  }),
}));
vi.mock("@norish/db/repositories/cookbooks", () => ({ getCookbookRow: vi.fn() }));
const getRecipePermissionPolicy = vi.hoisted(() => vi.fn());

vi.mock("@norish/shared-server/config/server-config-loader", () => ({
  getRecipePermissionPolicy,
}));

vi.mock("@norish/queue/api-handlers", () => ({
  requireQueueApiHandler: vi.fn(() => parseRecipeFromUrl),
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

vi.mock("@norish/shared-server/media/dish-color", () => ({
  withDishColor,
}));

vi.mock("@norish/shared-server/media/storage", () => ({
  deleteRecipeImagesDir: vi.fn(),
}));

const PARSED_RECIPE = {
  id: "recipe-77",
  name: "Imported Stew",
  image: "/recipes/recipe-77/photo.jpg",
  recipeIngredients: [],
  steps: [],
  tags: [],
  categories: [],
  images: [],
  videos: [],
};

describe("processImportJob", () => {
  beforeEach(() => {
    getHouseholdsSharedTo.mockResolvedValue([]);
    getRecipePermissionPolicy.mockResolvedValue({ view: "everyone" });
    findRecipeIdByUrlForAccount.mockResolvedValue(null);
    getDecryptedTokensByUserId.mockResolvedValue([]);
    parseRecipeFromUrl.mockResolvedValue({ recipe: PARSED_RECIPE, usedAI: false });
    withDishColor.mockImplementation(async (dto) => ({ ...dto, dishColor: "#7c4a1e" }));
    createRecipeWithRefs.mockResolvedValue({ status: "inserted", recipeId: "recipe-77" });
    dashboardRecipe.mockResolvedValue({ id: "recipe-77", name: "Imported Stew" });
  });

  it("creates the imported recipe with the extracted Dish Colour (URL-import path)", async () => {
    const { processRecipeImportJob } = await import("../../src/recipe-import/worker");

    await processRecipeImportJob({
      id: "job-1",
      attemptsMade: 0,
      opts: {},
      data: {
        url: "https://example.com/stew",
        recipeId: "recipe-77",
        userId: "user-1",
        householdId: "household-1",
      },
    } as unknown as Job<RecipeImportJobData>);

    expect(withDishColor).toHaveBeenCalledWith(PARSED_RECIPE);
    expect(createRecipeWithRefs).toHaveBeenCalledWith(
      "recipe-77",
      "user-1",
      expect.objectContaining({ name: "Imported Stew", dishColor: "#7c4a1e" })
    );
  });

  it("parses with the importing household's Categories", async () => {
    const { processRecipeImportJob } = await import("../../src/recipe-import/worker");

    await processRecipeImportJob({
      id: "job-1",
      attemptsMade: 0,
      opts: {},
      data: {
        url: "https://example.com/margarita",
        recipeId: "recipe-77",
        userId: "user-1",
        householdId: "household-1",
      },
    } as unknown as Job<RecipeImportJobData>);

    expect(parseRecipeFromUrl.mock.calls.at(-1)?.[2]?.householdCategories).toEqual([
      "Breakfast",
      "Drinks",
    ]);
  });

  it("parses with the household the importer is in when the job runs, not when it was queued", async () => {
    const { processRecipeImportJob } = await import("../../src/recipe-import/worker");

    await processRecipeImportJob({
      id: "job-1",
      attemptsMade: 0,
      opts: {},
      data: {
        url: "https://example.com/margarita",
        recipeId: "recipe-77",
        userId: "user-1",
        householdId: "household-left",
      },
    } as unknown as Job<RecipeImportJobData>);

    expect(parseRecipeFromUrl.mock.calls.at(-1)?.[2]?.householdCategories).toEqual([
      "Breakfast",
      "Drinks",
    ]);
  });

  it("announces the import to whoever may view it once stored, not when it started", async () => {
    const { processRecipeImportJob } = await import("../../src/recipe-import/worker");

    // View narrows to Household while the page is being parsed.
    parseRecipeFromUrl.mockImplementation(async () => {
      getRecipePermissionPolicy.mockResolvedValue({ view: "household" });

      return { recipe: PARSED_RECIPE, usedAI: false };
    });
    dashboardRecipe.mockResolvedValue({ id: "recipe-77", householdId: "household-1" });

    await processRecipeImportJob({
      id: "job-1",
      attemptsMade: 0,
      opts: {},
      data: {
        url: "https://example.com/stew",
        recipeId: "recipe-77",
        userId: "user-1",
        householdId: "household-1",
      },
    } as unknown as Job<RecipeImportJobData>);

    expect(publishRecipe).toHaveBeenCalledWith("imported", expect.anything(), {
      viewPolicy: "household",
      householdId: "household-1",
    });
  });

  it("keeps the import, its toast and placeholder to its household; a share hears a new recipe", async () => {
    const { processRecipeImportJob } = await import("../../src/recipe-import/worker");

    getRecipePermissionPolicy.mockResolvedValue({ view: "household" });
    getHouseholdsSharedTo.mockResolvedValue(["joneses"]);
    dashboardRecipe.mockResolvedValue({
      id: "recipe-77",
      householdId: "household-1",
      averageRating: null,
      ratingCount: 0,
    });

    await processRecipeImportJob({
      id: "job-1",
      attemptsMade: 0,
      opts: {},
      data: {
        url: "https://example.com/stew",
        recipeId: "recipe-77",
        userId: "user-1",
        householdId: "household-1",
      },
    } as unknown as Job<RecipeImportJobData>);

    const sent = publishRecipe.mock.calls as unknown as Array<[string, object, object]>;

    expect(sent.map(([event, , target]) => [event, target])).toEqual([
      ["importStarted", { viewPolicy: "household", householdId: "household-1" }],
      ["imported", { viewPolicy: "household", householdId: "household-1" }],
      ["created", { viewPolicy: "household", householdId: "joneses" }],
    ]);
    expect(sent[2]?.[1]).toEqual({
      recipe: { id: "recipe-77", householdId: "household-1", averageRating: null, ratingCount: 0 },
    });
  });

  it("ends on the existing recipe when the URL is already in the library", async () => {
    const { processRecipeImportJob } = await import("../../src/recipe-import/worker");

    findRecipeIdByUrlForAccount.mockResolvedValue("recipe-12");

    await expect(
      processRecipeImportJob({
        id: "job-2",
        attemptsMade: 0,
        opts: {},
        data: {
          url: "https://example.com/stew",
          recipeId: "recipe-78",
          userId: "user-1",
          householdId: "household-1",
        },
      } as unknown as Job<RecipeImportJobData>)
    ).resolves.toBe("recipe-12");
    expect(createRecipeWithRefs).not.toHaveBeenCalled();
  });

  it("leaves what the parser saw on the parsing step when the parse fails", async () => {
    const pythonParser = { recipe: { title: "" }, parser: { scraper: "SchemaScraper" } };

    parseRecipeFromUrl.mockRejectedValue(
      new ErrorWithDetail("Python parser returned recipe data without a valid title", {
        pythonParser,
      })
    );

    const { processRecipeImportJob } = await import("../../src/recipe-import/worker");
    const job = {
      id: "job-1",
      attemptsMade: 0,
      opts: {},
      progress: 0,
      updateProgress: vi.fn(async (progress: unknown) => {
        job.progress = progress;
      }),
      log: vi.fn(async () => 0),
      data: {
        url: "https://example.com/untitled",
        recipeId: "recipe-77",
        userId: "user-1",
        householdId: "household-1",
      },
    };

    await expect(
      processRecipeImportJob(job as unknown as Job<RecipeImportJobData>)
    ).rejects.toThrow("without a valid title");

    const timeline = readStepProgress(job.progress)?.attempts[0]?.timeline ?? [];

    expect(timeline.at(-1)).toMatchObject({ id: "parsing", detail: { pythonParser } });
  });

  it("leaves the parser diagnostics on the parsing step when AI extraction stood in", async () => {
    const pythonParser = { ok: true, recipe: { title: null } };
    const page = { title: "Stew", text: "Stew" };

    parseRecipeFromUrl.mockResolvedValue({
      recipe: PARSED_RECIPE,
      usedAI: true,
      parserDiagnostics: { pythonParser, page },
    });

    const { processRecipeImportJob } = await import("../../src/recipe-import/worker");
    const job = {
      id: "job-1",
      attemptsMade: 0,
      opts: {},
      progress: 0,
      updateProgress: vi.fn(async (progress: unknown) => {
        job.progress = progress;
      }),
      log: vi.fn(async () => 0),
      data: {
        url: "https://example.com/untitled",
        recipeId: "recipe-77",
        userId: "user-1",
        householdId: "household-1",
      },
    };

    await processRecipeImportJob(job as unknown as Job<RecipeImportJobData>);

    const timeline = readStepProgress(job.progress)?.attempts[0]?.timeline ?? [];

    expect(timeline.find((event) => event.id === "parsing")?.detail).toEqual({
      usedAI: true,
      pythonParser,
      page,
    });
  });

  describe("an AI failure (#645)", () => {
    const job = () =>
      ({
        id: "job-1",
        attemptsMade: 0,
        opts: { attempts: 3 },
        progress: 0,
        updateProgress: vi.fn(async () => undefined),
        log: vi.fn(async () => 0),
        data: {
          url: "https://www.instagram.com/reel/ABC123/",
          recipeId: "recipe-77",
          userId: "user-1",
          householdId: "household-1",
        },
      }) as unknown as Job<RecipeImportJobData>;

    /** How the video path hands an AI failure up: wrapped, with the original as cause. */
    const wrapped = (cause: Error) =>
      new Error(`Failed to process video recipe: ${cause.message}`, { cause });

    it("stops retrying a rate limit the SDK already retried", async () => {
      const rateLimited = new AIProviderError("The AI provider rate-limited the request.", {
        retryable: true,
      });

      rateLimitWaitMs.mockImplementation((error) => (error === rateLimited ? 15_000 : null));
      const original = wrapped(rateLimited);

      parseRecipeFromUrl.mockRejectedValue(original);

      const { processRecipeImportJob } = await import("../../src/recipe-import/worker");
      const failure = await processRecipeImportJob(job()).catch((error: unknown) => error);

      expect(failure).toBeInstanceOf(UnrecoverableError);
      expect((failure as Error).message).toBe(
        "Failed to process video recipe: The AI provider rate-limited the request."
      );
      expect((failure as Error).cause).toBe(original);
    });

    it("stops retrying an AI error no retry can fix", async () => {
      parseRecipeFromUrl.mockRejectedValue(wrapped(new AIConfigurationError("No API key.")));

      const { processRecipeImportJob } = await import("../../src/recipe-import/worker");

      await expect(processRecipeImportJob(job())).rejects.toBeInstanceOf(UnrecoverableError);
    });

    it("leaves a retryable AI error to the queue's attempts", async () => {
      const unusable = wrapped(new AIResponseError("missing required fields"));

      parseRecipeFromUrl.mockRejectedValue(unusable);

      const { processRecipeImportJob } = await import("../../src/recipe-import/worker");

      await expect(processRecipeImportJob(job())).rejects.toBe(unusable);
    });
  });

  it("stops retrying a page the Decision Model clearly says is not a recipe", async () => {
    const pythonParser = { recipe: { title: "" } };
    const verdict = new ErrorWithDetail(NOT_A_RECIPE_REASON, { pythonParser });

    parseRecipeFromUrl.mockRejectedValue(verdict);

    const { processRecipeImportJob } = await import("../../src/recipe-import/worker");
    const job = {
      id: "job-1",
      attemptsMade: 0,
      opts: { attempts: 3 },
      progress: 0,
      updateProgress: vi.fn(async (progress: unknown) => {
        job.progress = progress;
      }),
      log: vi.fn(async () => 0),
      data: {
        url: "https://example.com/about",
        recipeId: "recipe-77",
        userId: "user-1",
        householdId: "household-1",
      },
    };
    const failure = await processRecipeImportJob(job as unknown as Job<RecipeImportJobData>).catch(
      (error: unknown) => error
    );

    expect(failure).toBeInstanceOf(UnrecoverableError);
    expect((failure as Error).message).toBe(NOT_A_RECIPE_REASON);
    expect((failure as Error).cause).toBe(verdict);
    expect(readStepProgress(job.progress)?.attempts[0]?.timeline.at(-1)).toMatchObject({
      id: "parsing",
      detail: { pythonParser },
    });
  });

  it("stops retrying a private address the server refuses", async () => {
    parseRecipeFromUrl.mockRejectedValue(new Error(PRIVATE_ADDRESS_REASON));

    const { processRecipeImportJob } = await import("../../src/recipe-import/worker");
    const job = {
      id: "job-1",
      attemptsMade: 0,
      opts: { attempts: 3 },
      progress: 0,
      updateProgress: vi.fn(async (progress: unknown) => {
        job.progress = progress;
      }),
      log: vi.fn(async () => 0),
      data: {
        url: "http://192.168.1.1/",
        recipeId: "recipe-78",
        userId: "user-1",
        householdId: "household-1",
      },
    };
    const failure = await processRecipeImportJob(job as unknown as Job<RecipeImportJobData>).catch(
      (error: unknown) => error
    );

    expect(failure).toBeInstanceOf(UnrecoverableError);
    expect((failure as Error).message).toBe(PRIVATE_ADDRESS_REASON);
  });

  it("carries a possibly incomplete parse to the job monitor and the importer's toast", async () => {
    parseRecipeFromUrl.mockResolvedValue({
      recipe: PARSED_RECIPE,
      usedAI: false,
      incomplete: true,
    });

    const { processRecipeImportJob } = await import("../../src/recipe-import/worker");
    const job = {
      id: "job-1",
      attemptsMade: 0,
      opts: {},
      progress: 0,
      updateProgress: vi.fn(async (progress: unknown) => {
        job.progress = progress;
      }),
      log: vi.fn(async () => 0),
      data: {
        url: "https://example.com/thin",
        recipeId: "recipe-77",
        userId: "user-1",
        householdId: "household-1",
      },
    };

    await processRecipeImportJob(job as unknown as Job<RecipeImportJobData>);

    const timeline = readStepProgress(job.progress)?.attempts[0]?.timeline ?? [];

    expect(timeline.find((event) => event.id === "parsing")?.detail).toEqual({
      usedAI: false,
      incomplete: true,
    });
    expect(publishRecipe).toHaveBeenCalledWith(
      "imported",
      expect.objectContaining({ pendingRecipeId: "recipe-77", incomplete: true }),
      expect.anything()
    );
  });

  describe("site authentication tokens", () => {
    const token = (overrides: Record<string, unknown>) => ({
      id: "token",
      userId: "user-1",
      domain: "example.com",
      account: null,
      name: "sessionid",
      value: "secret",
      type: "cookie",
      version: 1,
      createdAt: new Date(),
      updatedAt: new Date(),
      ...overrides,
    });

    const runImport = async (url: string) => {
      const { processRecipeImportJob } = await import("../../src/recipe-import/worker");

      await processRecipeImportJob({
        id: "job-1",
        attemptsMade: 0,
        opts: {},
        data: {
          url,
          recipeId: "recipe-77",
          userId: "user-1",
          householdId: "household-1",
        },
      } as unknown as Job<RecipeImportJobData>);
    };

    const tokensPassedToParser = () =>
      (parseRecipeFromUrl.mock.calls.at(-1)?.[2]?.tokens ?? []) as { id: string }[];

    it("sends no tokens for a site the user has none for", async () => {
      getDecryptedTokensByUserId.mockResolvedValue([token({ id: "ig", domain: "instagram.com" })]);

      await runImport("https://example.com/stew");

      expect(parseRecipeFromUrl.mock.calls.at(-1)?.[2]?.tokens).toBeUndefined();
    });

    it("keeps one site's tokens off another site's import", async () => {
      getDecryptedTokensByUserId.mockResolvedValue([
        token({ id: "ig", domain: "instagram.com" }),
        token({ id: "ex", domain: "example.com" }),
      ]);

      await runImport("https://example.com/stew");

      expect(tokensPassedToParser().map((t) => t.id)).toEqual(["ex"]);
    });

    it("uses one account per import, never two at once", async () => {
      getDecryptedTokensByUserId.mockResolvedValue([
        token({ id: "alice", domain: "instagram.com", account: "alice" }),
        token({ id: "bob", domain: "instagram.com", account: "bob" }),
      ]);

      const used = new Set<string>();

      for (let i = 0; i < 50; i++) {
        await runImport("https://www.instagram.com/p/123");

        const ids = tokensPassedToParser().map((t) => t.id);

        expect(ids).toHaveLength(1);
        used.add(ids[0] as string);
      }

      expect([...used].sort()).toEqual(["alice", "bob"]);
    });
  });
});

describe("a reimport", () => {
  const reimportJob = () => ({
    id: "job-9",
    attemptsMade: 0,
    opts: {},
    data: {
      url: "https://example.com/stew",
      recipeId: "recipe-77",
      userId: "user-1",
      householdId: "household-1",
      reimportOf: "recipe-12",
    },
  });

  beforeEach(() => {
    vi.clearAllMocks();
    getHouseholdsSharedTo.mockResolvedValue([]);
    getRecipePermissionPolicy.mockResolvedValue({ view: "household" });
    getDecryptedTokensByUserId.mockResolvedValue([]);
    findRecipeIdByUrlForAccount.mockResolvedValue("recipe-12");
    parseRecipeFromUrl.mockResolvedValue({ recipe: PARSED_RECIPE, usedAI: true });
    reimportRecipe.mockResolvedValue({ applied: true, value: 5 });
    getRecipeFull.mockResolvedValue({ id: "recipe-12", householdId: "household-1", version: 5 });
  });

  it("writes over the recipe it refreshes, without a pending card or the duplicate check", async () => {
    const { processRecipeImportJob } = await import("../../src/recipe-import/worker");

    await expect(
      processRecipeImportJob(reimportJob() as unknown as Job<RecipeImportJobData>)
    ).resolves.toBe("recipe-12");

    expect(findRecipeIdByUrlForAccount).not.toHaveBeenCalled();
    expect(createRecipeWithRefs).not.toHaveBeenCalled();
    expect(reimportRecipe).toHaveBeenCalledWith(
      "recipe-12",
      "user-1",
      "household-1",
      PARSED_RECIPE,
      "recipe-77"
    );

    const sent = publishRecipe.mock.calls as unknown as Array<[string, object, object]>;

    expect(sent.map(([event]) => event)).toEqual(["updated"]);
    expect(sent[0]?.[1]).toEqual({
      recipe: { id: "recipe-12", householdId: "household-1", version: 5 },
      source: "reimport",
    });
    expect(announcePlannedRecipesChanged).toHaveBeenCalledWith(["recipe-12"]);
    expect(announceReimportedRecipe).toHaveBeenCalledWith("recipe-12", {
      userId: "user-1",
      householdId: "household-1",
    });
  });

  it("fails when the recipe it refreshes is gone", async () => {
    reimportRecipe.mockResolvedValue({ applied: false });

    const { processRecipeImportJob } = await import("../../src/recipe-import/worker");

    await expect(
      processRecipeImportJob(reimportJob() as unknown as Job<RecipeImportJobData>)
    ).rejects.toThrow("gone");
    expect(publishRecipe).not.toHaveBeenCalledWith("updated", expect.anything(), expect.anything());
  });

  it("reports a final failure as the refreshed recipe's, which its page listens for", async () => {
    const { startRecipeImportWorker } = await import("../../src/recipe-import/worker");

    startRecipeImportWorker();
    await worker.onFailed!(
      { ...reimportJob(), attemptsMade: 3, opts: { attempts: 3 } },
      new Error("boom")
    );

    expect(publishRecipe).toHaveBeenCalledWith(
      "failed",
      { reason: "boom", recipeId: "recipe-12", url: "https://example.com/stew" },
      expect.anything()
    );
  });
});
