import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { FullRecipeDTO } from "@norish/shared/contracts";
import {
  createTestQueryClient,
  createTestWrapper,
  fakePlatformAdapter,
} from "@norish/shared-react/platform/testing";

import type { InfiniteRecipeData } from "../library-cache";
import { createOutboxStore } from "../../offline/outbox-store";
import { createMemoryStorage } from "../../offline/testing/memory-storage";
import { RecipeChangedElsewhereError, useRecipesMutations } from "../use-recipes-mutations";

const server = vi.hoisted(() => ({
  create: vi.fn(),
  update: vi.fn(),
  convert: vi.fn(),
}));

vi.mock("../../reader", () => ({
  useReaderOwner: () => ({ userId: "user-1", householdId: "household-1" }),
}));
vi.mock("../../trpc", () => {
  const key =
    (...path: string[]) =>
    (input?: unknown) => [path, ...(input === undefined ? [] : [{ input }])];
  const procedure = (name: string, mutationFn: (input: unknown) => unknown) => ({
    mutationKey: () => [["recipes", name]],
    mutationOptions: (options?: object) => ({
      ...options,
      mutationKey: [["recipes", name]],
      mutationFn,
    }),
  });

  return {
    useTRPC: () => ({
      recipes: {
        list: { queryKey: key("recipes", "list"), pathKey: key("recipes", "list") },
        get: { queryKey: key("recipes", "get") },
        getPending: { queryKey: key("recipes", "getPending") },
        create: procedure("create", server.create),
        update: procedure("update", server.update),
        delete: procedure("delete", vi.fn()),
        convertMeasurements: procedure("convertMeasurements", server.convert),
      },
      library: {
        pathKey: () => [["library"]],
        list: { queryKey: key("library", "list"), pathKey: key("library", "list") },
      },
      cookbooks: { recipes: { pathKey: key("cookbooks", "recipes") } },
    }),
  };
});

const LIST_KEY = [["recipes", "list"], { input: {} }];
const detailKey = (id: string) => [["recipes", "get"], { input: { id } }];
const EMPTY_LIST: InfiniteRecipeData = {
  pages: [{ recipes: [], total: 0, nextCursor: null }],
  pageParams: [0],
};

function recipe(id: string, name: string) {
  return { id, name, systemUsed: "metric" as const, recipeIngredients: [], steps: [], tags: [] };
}

describe("useRecipesMutations", () => {
  let queryClient: ReturnType<typeof createTestQueryClient>;

  beforeEach(() => {
    for (const send of Object.values(server)) send.mockReset();
    queryClient = createTestQueryClient();
    queryClient.setQueryData(LIST_KEY, EMPTY_LIST);
  });

  afterEach(() => vi.unstubAllGlobals());

  const render = (...args: Parameters<typeof useRecipesMutations>) =>
    renderHook(() => useRecipesMutations(...args), { wrapper: createTestWrapper(queryClient) })
      .result;
  const settled = () =>
    act(async () => {
      await vi.waitFor(() => expect(queryClient.isMutating()).toBe(0));
    });
  const firstCard = () =>
    queryClient.getQueryData<InfiniteRecipeData>(LIST_KEY)?.pages[0]?.recipes[0];

  it("rolls back two overlapping creates that fail, lists and details as they were", async () => {
    const answers = [Promise.withResolvers<never>(), Promise.withResolvers<never>()];
    const soup = recipe("11111111-1111-4111-8111-111111111111", "Soup");
    const stew = recipe("22222222-2222-4222-8222-222222222222", "Stew");

    server.create
      .mockImplementationOnce(() => answers[0]!.promise)
      .mockImplementationOnce(() => answers[1]!.promise);
    const result = render();

    act(() => result.current.createRecipe(soup));
    act(() => result.current.createRecipe(stew));
    await act(async () => {
      await vi.waitFor(() =>
        expect(queryClient.getQueryData<InfiniteRecipeData>(LIST_KEY)?.pages[0]?.total).toBe(2)
      );
    });
    await act(async () => answers[0]!.reject(new Error("Bad recipe")));
    await act(async () => answers[1]!.reject(new Error("Bad recipe")));
    await settled();

    expect(queryClient.getQueryData(LIST_KEY)).toEqual(EMPTY_LIST);
    expect(queryClient.getQueryData(detailKey(soup.id))).toBeUndefined();
    expect(queryClient.getQueryData(detailKey(stew.id))).toBeUndefined();
  });

  describe("createRecipe", () => {
    it("shows the new recipe's page and card at once, before the server answers", async () => {
      const id = "11111111-1111-4111-8111-111111111111";

      server.create.mockReturnValue(new Promise(() => {}));
      const result = render();

      act(() =>
        result.current.createRecipe({
          id,
          name: "Metric recipe",
          systemUsed: "metric",
          recipeIngredients: [{ ingredientName: "chickpeas", amount: 400, unit: "gram", order: 0 }],
          steps: [{ step: "Mix", systemUsed: "metric", order: 0 }],
          tags: [{ name: "dinner" }],
        })
      );
      await act(async () => {
        await vi.waitFor(() => expect(queryClient.getQueryData(detailKey(id))).toBeDefined());
      });

      const detail = queryClient.getQueryData<FullRecipeDTO>(detailKey(id));

      expect(detail).toMatchObject({ id, name: "Metric recipe", systemUsed: "metric" });
      expect(detail?.recipeIngredients[0]).toMatchObject({
        ingredientName: "chickpeas",
        amount: 400,
        unit: "gram",
        systemUsed: "metric",
      });
      expect(firstCard()).toMatchObject({ id, name: "Metric recipe" });
      expect(server.create).toHaveBeenCalledWith(
        expect.objectContaining({ id, name: "Metric recipe" }),
        expect.anything()
      );
    });

    it.each([
      ["stored", () => server.create.mockResolvedValue("x"), "onSaved"],
      [
        "queued while offline",
        () => server.create.mockRejectedValue(new TypeError("Failed to fetch")),
        "onSaved",
      ],
      ["refused", () => server.create.mockRejectedValue(new Error("Busy")), "onFailed"],
    ] as const)("tells the caller a create %s", async (_, answer, told) => {
      answer();
      const after = { onSaved: vi.fn(), onFailed: vi.fn() };
      const result = render();

      act(() => result.current.createRecipe(recipe(crypto.randomUUID(), "Soup"), after));
      await settled();

      expect(after[told]).toHaveBeenCalledOnce();
      expect(after[told === "onSaved" ? "onFailed" : "onSaved"]).not.toHaveBeenCalled();
    });

    it("gives the new card the gallery's first image", async () => {
      server.create.mockReturnValue(new Promise(() => {}));
      const result = render();

      act(() =>
        result.current.createRecipe({
          ...recipe("22222222-2222-4222-8222-222222222222", "Gallery recipe"),
          images: [
            { image: "/recipes/22222222/second.jpg", order: 1 },
            { image: "/recipes/22222222/first.jpg", order: 0 },
          ],
        })
      );
      await act(async () => {
        await vi.waitFor(() => expect(firstCard()).toBeDefined());
      });

      expect(firstCard()).toMatchObject({ image: "/recipes/22222222/first.jpg" });
    });

    it("mints uuids for the new rows where crypto.randomUUID is missing", async () => {
      const id = "33333333-3333-4333-8333-333333333333";

      server.create.mockReturnValue(new Promise(() => {}));
      vi.stubGlobal("crypto", {
        getRandomValues: (bytes: Uint8Array) => bytes.map((_, index) => index + 1),
      });
      const result = render();

      act(() =>
        result.current.createRecipe({
          ...recipe(id, "LAN recipe"),
          recipeIngredients: [{ ingredientName: "lentils", order: 0 }],
        })
      );
      await act(async () => {
        await vi.waitFor(() => expect(queryClient.getQueryData(detailKey(id))).toBeDefined());
      });

      expect(
        queryClient.getQueryData<FullRecipeDTO>(detailKey(id))?.recipeIngredients[0]?.id
      ).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    });
  });

  describe("updateRecipe", () => {
    const detail: FullRecipeDTO = {
      id: "recipe-1",
      userId: "user-1",
      householdId: "household-1",
      name: "Original recipe",
      description: null,
      notes: null,
      url: null,
      originCountry: null,
      originCountryName: null,
      originRegion: null,
      provenanceNote: null,
      cuisines: [],
      originalSystem: null,
      dishColor: null,
      siteIcon: null,
      servings: 1,
      prepMinutes: null,
      cookMinutes: null,
      totalMinutes: null,
      calories: null,
      fat: null,
      carbs: null,
      protein: null,
      systemUsed: "us",
      createdAt: new Date(0),
      updatedAt: new Date(0),
      recipeIngredients: [],
      steps: [],
      tags: [],
      categories: [],
      author: { id: "user-1", name: "User", image: null, version: 1 },
      images: [],
      videos: [],
      version: 1,
    };

    async function update(seed: Partial<FullRecipeDTO>, input: Record<string, unknown>) {
      queryClient.setQueryData<FullRecipeDTO>(detailKey("recipe-1"), { ...detail, ...seed });
      server.update.mockReturnValue(new Promise(() => {}));
      const result = render();

      act(() => result.current.updateRecipe("recipe-1", input));
      await act(async () => {
        await vi.waitFor(() => expect(server.update).toHaveBeenCalled());
      });

      return queryClient.getQueryData<FullRecipeDTO>(detailKey("recipe-1"));
    }

    it("clears the previous site's icon while a changed address is being saved", async () => {
      const updated = await update(
        {
          url: "https://food.test/a",
          siteIcon: "/site-icons/0123456789abcdef0123456789abcdef.webp",
        },
        { url: "https://other.test/b" }
      );

      expect(updated?.siteIcon).toBeNull();
    });

    it("shows a changed measurement system at once", async () => {
      expect(await update({}, { systemUsed: "metric" })).toMatchObject({ systemUsed: "metric" });
    });

    it("keeps the detail whole when an edit adds rows and changes cuisines and tags", async () => {
      const italian = { id: "11111111-1111-4111-8111-111111111111", name: "Italian", version: 1 };
      const updated = await update(
        { cuisines: [italian], tags: [{ name: "pasta", version: 3 }] },
        {
          recipeIngredients: [{ ingredientName: "Basil", amount: "2", order: 0 }],
          cuisines: [],
          tags: [{ name: "pasta" }, { name: "quick" }],
        }
      );

      expect(updated?.recipeIngredients).toEqual([
        expect.objectContaining({ id: expect.any(String), ingredientName: "Basil", amount: 2 }),
      ]);
      expect(updated?.cuisines).toEqual([]);
      expect(updated?.tags).toEqual([
        { name: "pasta", version: 3 },
        { name: "quick", version: 1 },
      ]);
    });

    it("shows a line's range at once, and a line without one as one amount", async () => {
      const updated = await update(
        {},
        {
          recipeIngredients: [
            { ingredientName: "oil", amount: 1, amountMax: 2, order: 0 },
            { ingredientName: "salt", amount: 1, amountMax: 1, order: 1 },
            { ingredientName: "pepper", amount: 1, order: 2 },
          ],
        }
      );

      expect(
        updated?.recipeIngredients.map(({ amount, amountMax }) => [amount, amountMax])
      ).toEqual([
        [1, 2],
        [1, null],
        [1, null],
      ]);
    });

    const opened = () => queryClient.getQueryData<FullRecipeDTO>(detailKey("recipe-1"));

    it("keeps the version the server gave, and sends the one the edit was made on", async () => {
      expect(await update({ version: 4 }, { name: "Renamed", version: 4 })).toMatchObject({
        name: "Renamed",
        version: 4,
      });
      expect(server.update).toHaveBeenCalledWith(
        expect.objectContaining({ id: "recipe-1", version: 4 }),
        expect.anything()
      );
    });

    it("does not show an edit made on a version the cache has moved past", async () => {
      expect(await update({ version: 6 }, { name: "Mine", version: 5 })).toMatchObject({
        name: "Original recipe",
        version: 6,
      });
    });

    it("rolls a refused edit back and refetches, leaving the telling to the Outbox", async () => {
      const adapter = fakePlatformAdapter();

      queryClient.setQueryData<FullRecipeDTO>(detailKey("recipe-1"), detail);
      server.update.mockResolvedValue({ stale: true, version: null });
      const result = renderHook(() => useRecipesMutations(), {
        wrapper: createTestWrapper(queryClient, adapter),
      }).result;

      act(() => result.current.updateRecipe("recipe-1", { name: "Mine", version: 1 }));
      await settled();

      expect(opened()).toMatchObject({ name: "Original recipe", version: 1 });
      expect(queryClient.getQueryState(detailKey("recipe-1"))?.isInvalidated).toBe(true);
      expect(adapter.toast.show).not.toHaveBeenCalled();
    });

    it("keeps the version an applied edit stored, and a convert after it sends that", async () => {
      queryClient.setQueryData<FullRecipeDTO>(detailKey("recipe-1"), detail);
      server.update.mockResolvedValue({ stale: false, version: 2 });
      server.convert.mockResolvedValue(undefined);
      const result = render();

      act(() => result.current.updateRecipe("recipe-1", { name: "Mine", version: 1 }));
      await settled();
      act(() => result.current.convertMeasurements("recipe-1", "metric", opened()!.version));
      await settled();

      expect(opened()).toMatchObject({ name: "Mine", version: 2 });
      expect(server.convert).toHaveBeenCalledWith(
        expect.objectContaining({ recipeId: "recipe-1", version: 2 }),
        expect.anything()
      );
    });

    it("does not move the version back when a newer one is already shown", async () => {
      queryClient.setQueryData<FullRecipeDTO>(detailKey("recipe-1"), detail);
      server.update.mockImplementation(async () => {
        queryClient.setQueryData<FullRecipeDTO>(detailKey("recipe-1"), { ...detail, version: 5 });

        return { stale: false, version: 2 };
      });
      const result = render();

      act(() => result.current.updateRecipe("recipe-1", { name: "Mine", version: 1 }));
      await settled();

      expect(opened()?.version).toBe(5);
    });

    it("puts no stored version on content a refetch read before the edit, and refetches", async () => {
      queryClient.setQueryData<FullRecipeDTO>(detailKey("recipe-1"), detail);
      server.update.mockImplementation(async () => {
        queryClient.setQueryData<FullRecipeDTO>(detailKey("recipe-1"), { ...detail });

        return { stale: false, version: 2 };
      });
      const result = render();

      act(() => result.current.updateRecipe("recipe-1", { name: "Mine", version: 1 }));
      await settled();

      expect(opened()).toMatchObject({ name: "Original recipe", version: 1 });
      expect(queryClient.getQueryState(detailKey("recipe-1"))?.isInvalidated).toBe(true);
    });

    it("tells the caller a rejected save failed, after rolling it back", async () => {
      queryClient.setQueryData<FullRecipeDTO>(detailKey("recipe-1"), detail);
      server.update.mockRejectedValue(new Error("No permission"));
      const onSaved = vi.fn();
      const onFailed = vi.fn();
      const result = render();

      act(() =>
        result.current.updateRecipe("recipe-1", { name: "Mine", version: 1 }, { onSaved, onFailed })
      );
      await settled();

      expect(onFailed).toHaveBeenCalledWith(expect.objectContaining({ message: "No permission" }));
      expect(onSaved).not.toHaveBeenCalled();
      expect(opened()).toMatchObject({ name: "Original recipe" });
    });

    it("tells the caller a stored save was saved", async () => {
      queryClient.setQueryData<FullRecipeDTO>(detailKey("recipe-1"), detail);
      server.update.mockResolvedValue({ stale: false, version: 2 });
      const onSaved = vi.fn();
      const onFailed = vi.fn();
      const result = render();

      act(() =>
        result.current.updateRecipe("recipe-1", { name: "Mine", version: 1 }, { onSaved, onFailed })
      );
      await settled();

      expect(onSaved).toHaveBeenCalledOnce();
      expect(onFailed).not.toHaveBeenCalled();
    });

    it("tells the caller a save refused as stale was not saved", async () => {
      queryClient.setQueryData<FullRecipeDTO>(detailKey("recipe-1"), detail);
      server.update.mockResolvedValue({ stale: true, version: null });
      const onSaved = vi.fn();
      const onFailed = vi.fn();
      const result = render();

      act(() =>
        result.current.updateRecipe("recipe-1", { name: "Mine", version: 1 }, { onSaved, onFailed })
      );
      await settled();

      expect(onFailed).toHaveBeenCalledWith(expect.any(RecipeChangedElsewhereError));
      expect(onSaved).not.toHaveBeenCalled();
    });

    it("keeps a second edit when the first fails, and sends the second at its own base", async () => {
      const first = Promise.withResolvers<never>();

      queryClient.setQueryData<FullRecipeDTO>(detailKey("recipe-1"), detail);
      server.update
        .mockImplementationOnce(() => first.promise)
        .mockImplementationOnce(() => new Promise(() => {}));
      const result = render();

      act(() => result.current.updateRecipe("recipe-1", { name: "First", version: 1 }));
      act(() => result.current.updateRecipe("recipe-1", { name: "Second", version: 1 }));
      await act(async () => first.reject(new Error("Bad recipe")));
      await act(async () => {
        await vi.waitFor(() => expect(server.update).toHaveBeenCalledTimes(2));
      });

      expect(opened()).toMatchObject({ name: "Second", version: 1 });
      expect(server.update).toHaveBeenLastCalledWith(
        expect.objectContaining({ version: 1, data: expect.objectContaining({ name: "Second" }) }),
        expect.anything()
      );
    });

    it.each([
      ["refused as stale", () => Promise.resolve({ stale: true, version: null })],
      ["failed", () => Promise.reject(new Error("Bad recipe"))],
    ])(
      "keeps a queued edit on screen when the one behind it is %s, with no refetch",
      async (_case, refuse) => {
        const outbox = createOutboxStore(createMemoryStorage().outbox);
        const unanswered = Promise.withResolvers<void>();

        queryClient.setQueryData<FullRecipeDTO>(detailKey("recipe-1"), detail);
        // The first gets no answer and goes to the Outbox, as the Outbox link stores it.
        server.update
          .mockImplementationOnce(async (input: unknown) => {
            await unanswered.promise;
            await outbox.enqueue({
              id: "first",
              ownerId: "u1",
              householdId: "h1",
              path: "recipes.update",
              input,
              entityId: null,
              operationId: "op-1",
              headers: {},
            });
            throw new TypeError("Failed to fetch");
          })
          .mockImplementationOnce(refuse);
        const result = render();

        act(() => result.current.updateRecipe("recipe-1", { name: "First", version: 1 }));
        act(() => result.current.updateRecipe("recipe-1", { name: "Second", version: 1 }));
        await act(async () => {
          await vi.waitFor(() => expect(queryClient.isMutating()).toBe(1));
        });
        await act(async () => unanswered.resolve());
        await settled();

        expect(opened()).toMatchObject({ name: "First", version: 1 });
        expect(queryClient.getQueryState(detailKey("recipe-1"))?.isInvalidated).toBe(false);
        expect((await outbox.loadAll()).map((entry) => entry.input)).toEqual([
          expect.objectContaining({
            id: "recipe-1",
            data: expect.objectContaining({ name: "First" }),
          }),
        ]);
      }
    );

    it("sends an edit of another recipe while one is still waiting", async () => {
      server.update.mockReturnValue(new Promise(() => {}));
      const result = render();

      act(() => result.current.updateRecipe("recipe-1", { name: "One", version: 1 }));
      act(() => result.current.updateRecipe("recipe-2", { name: "Two", version: 1 }));
      await act(async () => {
        await vi.waitFor(() => expect(server.update).toHaveBeenCalledTimes(2));
      });
    });
  });
});
