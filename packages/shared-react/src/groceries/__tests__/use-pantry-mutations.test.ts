import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { PantryFoodSaveInput, PantryIngredientDto } from "@norish/shared/contracts";
import { mergePantryEntry, usePantryMutations } from "@norish/shared-react/groceries";
import {
  createTestQueryClient,
  createTestWrapper,
  fakePlatformAdapter,
} from "@norish/shared-react/platform/testing";
import { PANTRY_AMOUNT_MAX } from "@norish/shared/lib/pantry";
import { BASE_SPELLING_RULES } from "@norish/shared/lib/spelling-keys";

import { householdQueryKey } from "../../offline/household";
import { readUnderWay } from "../../offline/testing";
import { READER as MEMBER } from "../../reader/__tests__/test-utils";
import { usePantryCache, writesOf } from "../use-pantry-cache";
import { fakePantryServer } from "./fake-pantry-server";
import { createMockPantryIngredient, savesOf } from "./test-utils";

/** The Pantry list's key, as the mocked `pantry.entries` gives it. */
const PANTRY_KEY = vi.hoisted(() => ["pantry", "entries"]);

/** What each procedure is sent; a test answers or refuses it by its implementation. */
const sent = vi.hoisted(() => ({ addFood: vi.fn(), saveFood: vi.fn() }));

vi.mock("../../config", async () => {
  const { default: units } = await import("@norish/config/units.default.json");

  return { useSpellingRules: () => BASE_SPELLING_RULES, useUnitsQuery: () => ({ units }) };
});
vi.mock("../../reader/use-today", () => ({ useToday: () => "2026-12-13" }));

vi.mock("../../trpc", () => {
  /** A procedure's mutation options as tRPC builds them: the caller's own, and its send. */
  const procedure = (name: keyof typeof sent) => ({
    mutationOptions: (options?: object) => ({
      ...options,
      mutationKey: [["pantry", name]],
      mutationFn: sent[name],
    }),
  });

  return {
    useTRPC: () => ({
      pantry: {
        pathKey: () => [["pantry"]],
        entries: { queryKey: () => PANTRY_KEY },
        addFood: procedure("addFood"),
        saveFood: procedure("saveFood"),
      },
    }),
  };
});

const SALT = createMockPantryIngredient({ id: "salt", ingredientId: "i-salt", name: "Salt" });
const PICKED_SALT = { ingredientId: "i-salt", name: "Salt", ancestorIds: [], localeNames: {} };

/** What an add answers: the entry sent as stored, or the one the server has. */
const storedAs = (entry: Partial<PantryIngredientDto>) => ({
  entries: [createMockPantryIngredient(entry)],
  removedIds: [],
});

/** Answers the next send of a procedure when the test says, the way a slow server does. */
function answerLater(send: typeof sent.addFood) {
  const answer = Promise.withResolvers<unknown>();

  send.mockImplementationOnce(() => answer.promise);

  return answer;
}

describe("usePantryMutations", () => {
  let queryClient: ReturnType<typeof createTestQueryClient>;

  beforeEach(() => {
    queryClient = createTestQueryClient();
    for (const send of Object.values(sent)) send.mockReset();
  });

  const render = () =>
    renderHook(() => usePantryMutations(), { wrapper: createTestWrapper(queryClient) });
  const renderMember = () =>
    renderHook(() => usePantryMutations(), {
      wrapper: createTestWrapper(queryClient, fakePlatformAdapter("phone", MEMBER)),
    });
  const settled = () =>
    act(async () => {
      await vi.waitFor(() => expect(queryClient.isMutating()).toBe(0));
    });

  const rows = () => queryClient.getQueryData<PantryIngredientDto[]>(PANTRY_KEY) ?? [];

  it("settles both of two adds that overlap, each with its own answer", async () => {
    queryClient.setQueryData(PANTRY_KEY, []);
    const { result } = render();
    const first = answerLater(sent.addFood);
    const second = answerLater(sent.addFood);
    const answers: string[] = [];

    act(() => {
      void result.current.addPantryIngredient("Salt").then((id) => answers.push(`salt ${id}`));
    });
    act(() => {
      void result.current.addPantryIngredient("Pepper").then((id) => answers.push(`pepper ${id}`));
    });
    // The household already kept salt: the server answers with that item's id.
    await act(async () => first.resolve(storedAs({ ...SALT, id: "kept-salt" })));
    await vi.waitFor(() => expect(sent.addFood).toHaveBeenCalledTimes(2));
    await act(async () => second.resolve(storedAs(sent.addFood.mock.calls[1]![0])));
    await settled();

    expect(answers).toEqual(["salt kept-salt", expect.stringMatching(/^pepper /)]);
    // The folded add settles on the server's id straight away, before the Pantry is read again.
    expect(rows()).toHaveLength(2);
    expect(rows()).toEqual(
      expect.arrayContaining([
        { ...SALT, id: "kept-salt" },
        expect.objectContaining({ name: "Pepper" }),
      ])
    );
    expect(queryClient.getQueryState(PANTRY_KEY)?.isInvalidated).toBe(true);
  });

  it("keeps both of two overlapping adds when each is answered before its echo", async () => {
    queryClient.setQueryData(PANTRY_KEY, []);
    const { result } = render();
    const first = answerLater(sent.addFood);
    const second = answerLater(sent.addFood);

    act(() => void result.current.addPantryIngredient("Salt"));
    act(() => void result.current.addPantryIngredient("Pepper"));
    await vi.waitFor(() => expect(sent.addFood).toHaveBeenCalledOnce());
    await act(async () => first.resolve(storedAs(sent.addFood.mock.calls[0]![0])));
    await vi.waitFor(() => expect(sent.addFood).toHaveBeenCalledTimes(2));
    await act(async () => second.resolve(storedAs(sent.addFood.mock.calls[1]![0])));
    await settled();

    expect(
      queryClient.getQueryData<PantryIngredientDto[]>(PANTRY_KEY)?.map((row) => row.name)
    ).toEqual(["Salt", "Pepper"]);
    expect(queryClient.getQueryState(PANTRY_KEY)?.isInvalidated).toBe(true);
  });

  it("shows an answered add as stored, which its echo then leaves as it is", async () => {
    queryClient.setQueryData(PANTRY_KEY, []);
    const { result } = render();

    sent.addFood.mockImplementationOnce(({ id }: { id: string }) => storedAs({ ...SALT, id }));
    await act(async () => {
      await result.current.addPantryIngredient("salt");
    });
    await settled();

    const held = rows();

    expect(held).toEqual([{ ...SALT, id: expect.any(String) }]);
    expect(mergePantryEntry(held, { ...held[0]! })).toBe(held);
  });

  it("keeps an add Queued in the Outbox on the list, under the id it was sent with", async () => {
    queryClient.setQueryData(PANTRY_KEY, []);
    const { result } = render();

    // Unreachable and admitted to the Outbox: the Queued signal.
    sent.addFood.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    let answer: string | undefined;

    await act(async () => {
      answer = await result.current.addPantryIngredient("Salt");
    });
    await settled();

    const rows = queryClient.getQueryData<PantryIngredientDto[]>(PANTRY_KEY);

    expect(rows?.map(({ id, name }) => ({ id, name }))).toEqual([{ id: answer, name: "Salt" }]);
    expect(queryClient.getQueryState(PANTRY_KEY)?.isInvalidated).toBe(false);
  });

  it("says a refused add failed, naming the food where the caller named it, and resolves null", async () => {
    queryClient.setQueryData(PANTRY_KEY, []);
    const platform = fakePlatformAdapter();
    const { result } = renderHook(() => usePantryMutations(), {
      wrapper: createTestWrapper(queryClient, platform),
    });
    const answers: (string | null)[] = [];

    sent.addFood.mockRejectedValueOnce(new Error("forbidden"));
    sent.addFood.mockRejectedValueOnce(new Error("forbidden"));
    await act(async () => {
      answers.push(await result.current.addPantryIngredient("Salt", "Sea salt"));
      answers.push(await result.current.addPantryIngredient("Pepper"));
    });

    expect(answers).toEqual([null, null]);
    expect(platform.toast.show).toHaveBeenNthCalledWith(1, {
      severity: "danger",
      title: "groceries.pantry.keepFailed",
    });
    expect(platform.toast.show).toHaveBeenNthCalledWith(2, {
      severity: "danger",
      title: "groceries.panel.keepFailed",
    });
    expect(queryClient.getQueryState(PANTRY_KEY)?.isInvalidated).toBe(true);
  });

  it.each([
    ["a new food", []],
    ["a kept food", [createMockPantryIngredient({ id: "milk", name: "milk", amount: 1 })]],
  ])("takes a refused add of %s out at once while a later send waits Queued", async (_, kept) => {
    queryClient.setQueryData(PANTRY_KEY, [SALT, ...kept]);
    const { result } = render();
    const refused = answerLater(sent.addFood);
    const queued = answerLater(sent.addFood);

    act(() => {
      void result.current.addPantryIngredient("milk", "milk", { amount: 2 }, { oneFood: true });
      void result.current.addPantryIngredient("bread", "bread", {}, { oneFood: true });
    });
    expect(rows().map(({ name, amount }) => [name, amount])).toEqual([
      ["Salt", null],
      ["milk", kept.length > 0 ? 3 : 2],
      ["bread", null],
    ]);
    await act(async () => refused.reject(new Error("forbidden")));
    await vi.waitFor(() => expect(sent.addFood).toHaveBeenCalledTimes(2));
    await act(async () => queued.reject(new TypeError("Failed to fetch")));
    await settled();

    expect(rows().map(({ name, amount }) => [name, amount])).toEqual([
      ["Salt", null],
      ...kept.map(({ name, amount }) => [name, amount]),
      ["bread", null],
    ]);
  });

  it("says nothing of an add Queued in the Outbox", async () => {
    queryClient.setQueryData(PANTRY_KEY, []);
    const platform = fakePlatformAdapter();
    const { result } = renderHook(() => usePantryMutations(), {
      wrapper: createTestWrapper(queryClient, platform),
    });

    sent.addFood.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    await act(async () => {
      await result.current.addPantryIngredient("Salt", "Salt");
    });

    expect(platform.toast.show).not.toHaveBeenCalled();
  });

  it("keeps no write on its way whose mutation was cleared", async () => {
    queryClient.setQueryData(PANTRY_KEY, []);
    const { result } = render();
    const underWay = () => writesOf(queryClient, [["pantry"]]);

    answerLater(sent.addFood);
    act(() => void result.current.addPantryIngredient("Salt"));
    expect(underWay()).toHaveLength(1);
    // As an account switch or a reset clears it.
    queryClient.getMutationCache().clear();

    expect(underWay()).toEqual([]);
  });

  describe("folding as the server will", () => {
    const milk = (overrides: Partial<PantryIngredientDto> = {}) =>
      createMockPantryIngredient({
        id: "milk",
        ingredientId: "i-milk",
        name: "milk",
        amount: 1,
        unit: "liter",
        expiryDate: "2026-12-18",
        version: 4,
        ...overrides,
      });
    const PICKED_MILK = { ingredientId: "i-milk", name: "milk" };
    const FRIDAY = { amount: 2, unit: "liter", expiryDate: "2026-12-18" };
    const later = milk({ id: "later", expiryDate: "2026-12-22", version: 1 });
    const isInvalidated = () => queryClient.getQueryState(PANTRY_KEY)?.isInvalidated;

    it("folds an add into the entry with its date and unit, and resolves to that entry", async () => {
      queryClient.setQueryData(PANTRY_KEY, [milk()]);
      const { result } = renderMember();

      sent.addFood.mockResolvedValueOnce(storedAs(milk({ amount: 3, version: 5 })));
      let id: string | null = null;

      await act(async () => {
        id = await result.current.addPantryIngredient(PICKED_MILK, "milk", FRIDAY);
      });
      await settled();

      expect(id).toBe("milk");
      expect(sent.addFood.mock.calls[0]![0]).toMatchObject({ ingredientId: "i-milk", ...FRIDAY });
      expect(rows()).toEqual([milk({ amount: 3, version: 5 })]);
      expect(isInvalidated()).toBe(true);
    });

    it("writes a unit by its id, so one typed two ways is one entry", async () => {
      queryClient.setQueryData(PANTRY_KEY, []);
      const { result } = render();

      answerLater(sent.addFood);
      act(() => void result.current.addPantryIngredient("rice", "rice", { amount: 1, unit: "kg" }));
      act(
        () =>
          void result.current.addPantryIngredient("rice", "rice", { amount: 2, unit: "kilogram" })
      );

      expect(rows()).toMatchObject([{ name: "rice", amount: 3, unit: "kilogram" }]);
      await vi.waitFor(() => expect(sent.addFood).toHaveBeenCalledOnce());
      expect(sent.addFood.mock.calls[0]![0]).toMatchObject({ amount: 1, unit: "kilogram" });
    });

    it("folds two typed adds in a row into one entry, whose versions match the server's", async () => {
      queryClient.setQueryData(PANTRY_KEY, []);
      const { result } = render();
      const answers = [answerLater(sent.addFood), answerLater(sent.addFood)];

      act(() => void result.current.addPantryIngredient("bread", "bread", { amount: 2 }));
      act(() => void result.current.addPantryIngredient("Bread", "Bread", { amount: 1 }));
      expect(rows()).toMatchObject([{ name: "bread", amount: 3, version: 2 }]);

      const [{ id }] = rows() as [PantryIngredientDto];

      await act(async () =>
        answers.forEach((answer, n) =>
          answer.resolve(storedAs({ id, name: "bread", amount: 2 + n, version: 1 + n }))
        )
      );
      await settled();
      expect(rows()).toMatchObject([{ id, amount: 3, version: 2 }]);
      expect(isInvalidated()).toBe(true);
    });

    it("shows a comma list as an entry of its own until the server answers", async () => {
      const bread = createMockPantryIngredient({ id: "bread", name: "bread", amount: 1 });

      queryClient.setQueryData(PANTRY_KEY, [bread]);
      const { result } = render();
      const answer = answerLater(sent.addFood);

      act(
        () =>
          void result.current.addPantryIngredient(
            "bread, milk",
            "bread, milk",
            { amount: 2 },
            { splitCommas: true }
          )
      );
      expect(rows()).toMatchObject([bread, { name: "bread and milk", amount: 2 }]);
      await vi.waitFor(() => expect(sent.addFood).toHaveBeenCalledOnce());
      expect(sent.addFood.mock.calls[0]![0]).toMatchObject({
        name: "bread, milk",
        splitCommas: true,
        amount: 2,
      });

      const stored = [
        { ...bread, amount: 3, version: 2 },
        createMockPantryIngredient({ id: "milk", name: "milk", amount: 2 }),
      ];

      await act(async () => answer.resolve({ entries: stored, removedIds: [] }));
      await settled();
      expect(rows()).toEqual(stored);
    });

    it("folds a comma list into no food whose name its foods make together, as an and list", () => {
      const held = createMockPantryIngredient({ id: "held", name: "coconut milk", amount: 3 });

      for (const text of ["coconut, milk", "coconut and milk"]) {
        queryClient.setQueryData(PANTRY_KEY, [held]);
        const { result } = render();

        answerLater(sent.addFood);
        act(
          () =>
            void result.current.addPantryIngredient(
              text,
              text,
              { amount: 2 },
              { splitCommas: true }
            )
        );
        expect(rows(), text).toMatchObject([held, { name: "coconut and milk", amount: 2 }]);
      }
    });

    it.each(["coconut & milk", "coconut milk"])(
      "keeps a text that may name several foods apart from one that does not, %s first",
      (first) => {
        queryClient.setQueryData(PANTRY_KEY, []);
        const { result } = render();
        const texts = [first, first === "coconut milk" ? "coconut & milk" : "coconut milk"];

        answerLater(sent.addFood);
        for (const text of texts)
          act(
            () =>
              void result.current.addPantryIngredient(
                text,
                text,
                { amount: 1 },
                { splitCommas: true }
              )
          );

        expect(rows()).toMatchObject(texts.map((name) => ({ name, amount: 1, version: 1 })));
      }
    );

    it("folds an add into an entry its food holds under another name", () => {
      const held = milk({ localeNames: { nl: "melk" } });

      queryClient.setQueryData(PANTRY_KEY, [held]);
      const { result } = render();
      const later = { amount: 1, expiryDate: "2026-12-24" };
      const options = { splitCommas: true };

      answerLater(sent.addFood);
      act(() => void result.current.addPantryIngredient("melk", "melk", later, options));
      act(() => void result.current.addPantryIngredient("milk", "milk", later, options));
      expect(rows()).toMatchObject([held, { name: "melk", amount: 2 }]);
    });

    it("sends a To add row as one food, folded into the entry of its food", async () => {
      const held = milk({ localeNames: { nl: "melk" } });

      queryClient.setQueryData(PANTRY_KEY, [held]);
      const { result } = render();

      answerLater(sent.addFood);
      act(() => void result.current.addPantryIngredient("melk", "melk", {}, { oneFood: true }));
      expect(rows()).toMatchObject([held]);
      await vi.waitFor(() => expect(sent.addFood).toHaveBeenCalledOnce());
      expect(sent.addFood.mock.calls[0]![0]).toMatchObject({ name: "melk", oneFood: true });
      expect(sent.addFood.mock.calls[0]![0]).not.toHaveProperty("splitCommas");
    });

    it("shows one food added as one under its whole name, commas included", () => {
      queryClient.setQueryData(PANTRY_KEY, []);
      const { result } = render();
      const text = "coconut, milk";

      answerLater(sent.addFood);
      act(() => void result.current.addPantryIngredient(text, text, {}, { oneFood: true }));
      expect(rows()).toMatchObject([{ name: text }]);
    });

    it("shows and sends a comma as typed where it separates no foods", async () => {
      queryClient.setQueryData(PANTRY_KEY, []);
      const { result } = render();

      answerLater(sent.addFood);
      act(() => void result.current.addPantryIngredient("onions, diced"));
      expect(rows()).toMatchObject([{ name: "onions, diced" }]);
      await vi.waitFor(() => expect(sent.addFood).toHaveBeenCalledOnce());
      expect(sent.addFood.mock.calls[0]![0]).not.toHaveProperty("splitCommas");
    });

    it("restocks a run-out food under the add's id, named as it was", () => {
      const localeNames = { nl: "melk" };

      queryClient.setQueryData(PANTRY_KEY, [milk({ runOut: true, expiryDate: null, localeNames })]);
      const { result } = render();

      answerLater(sent.addFood);
      act(() => void result.current.addPantryIngredient(PICKED_MILK, "milk", FRIDAY));

      const id = expect.not.stringMatching(/^milk$/);

      expect(rows()).toEqual([milk({ ...FRIDAY, id, userId: "", version: 1, localeNames })]);
    });

    it("reads the Pantry again after an add the server folded elsewhere", async () => {
      queryClient.setQueryData(PANTRY_KEY, [milk()]);
      const { result } = render();

      // "halfvolle" is a spelling of milk only the server knows.
      sent.addFood.mockResolvedValueOnce(storedAs(milk({ version: 5 })));
      await act(async () => {
        await result.current.addPantryIngredient("halfvolle", "halfvolle", FRIDAY);
      });
      await settled();

      expect(rows()).toEqual([milk({ version: 5 })]);
      expect(isInvalidated()).toBe(true);
    });

    it("shows a save of several changes at once, and sends it as one", async () => {
      queryClient.setQueryData(PANTRY_KEY, [milk(), later, SALT]);
      const { result } = render();
      const save = {
        id: "milk",
        entries: [
          { id: "milk", version: 4, edit: { expiryDate: "2026-12-22", amount: 5 } },
          { id: "later", version: 1, edit: { expiryDate: "2026-12-18" } },
        ],
      };

      sent.saveFood.mockResolvedValue({ success: true, stale: false, removedIds: [] });
      act(() => result.current.savePantryFood(save));
      // Trading dates, neither folds into the other.
      expect(rows()).toEqual([
        milk({ amount: 5, expiryDate: "2026-12-22", version: 5 }),
        { ...later, expiryDate: "2026-12-18", version: 2 },
        SALT,
      ]);
      await settled();

      expect(sent.saveFood.mock.calls.map(([input]) => input)).toEqual([save]);
      expect(isInvalidated()).toBe(true);
    });

    it("leaves the last entry used as run out, and restocks it under the restock's id", async () => {
      queryClient.setQueryData(PANTRY_KEY, [milk(), later]);
      const { result } = render();

      sent.saveFood.mockResolvedValue({ success: true, stale: false, removedIds: ["milk"] });
      act(() =>
        result.current.savePantryFood({
          id: "milk",
          entries: [
            { id: "milk", version: 4, used: true },
            { id: "later", version: 1, used: true },
          ],
        })
      );
      const ranOut = { ...later, runOut: true, expiryDate: null, version: 2 };

      expect(rows()).toEqual([ranOut]);
      act(() =>
        result.current.savePantryFood({
          id: "later",
          entries: [],
          restock: { id: "new", ...FRIDAY },
        })
      );
      expect(rows()).toEqual([{ ...ranOut, ...FRIDAY, id: "new", runOut: false, version: 1 }]);
      await settled();
    });

    it("refuses all of a save of which one entry moved on, sending nothing", () => {
      const held = [milk(), later];

      queryClient.setQueryData(PANTRY_KEY, held);
      const platform = fakePlatformAdapter();
      const { result } = renderHook(() => usePantryMutations(), {
        wrapper: createTestWrapper(queryClient, platform),
      });

      act(() =>
        result.current.savePantryFood({
          id: "milk",
          entries: [
            { id: "milk", version: 3, used: true },
            { id: "later", version: 1, edit: { amount: 9 } },
          ],
        })
      );
      expect(rows()).toBe(held);
      expect(sent.saveFood).not.toHaveBeenCalled();
      expect(platform.showError).toHaveBeenCalledWith(
        "common.changedElsewhere.title",
        expect.any(String)
      );
    });

    it.each([
      ["refused as stale", { success: true, stale: true, removedIds: [] }],
      ["that left less than shown", { success: true, stale: false, removedIds: ["milk"] }],
    ])("reads the Pantry again after a save %s", async (_, answer) => {
      queryClient.setQueryData(PANTRY_KEY, [milk()]);
      const { result } = render();

      sent.saveFood.mockResolvedValueOnce(answer);
      act(() => result.current.savePantryFood(savesOf.edit(milk(), { amount: 5 })));
      await settled();

      expect(isInvalidated()).toBe(true);
    });

    it("keeps a save Queued in the Outbox", async () => {
      queryClient.setQueryData(PANTRY_KEY, [milk()]);
      const { result } = render();

      sent.saveFood.mockRejectedValueOnce(new TypeError("Failed to fetch"));
      act(() => result.current.savePantryFood(savesOf.edit(milk(), { amount: 5 })));
      await settled();

      expect(rows()).toEqual([milk({ amount: 5, version: 5 })]);
      expect(isInvalidated()).toBe(false);
    });

    it("takes every entry of a food out, and no other food", async () => {
      queryClient.setQueryData(PANTRY_KEY, [milk(), SALT, later]);
      const { result } = render();

      sent.saveFood.mockResolvedValueOnce({
        success: true,
        stale: false,
        removedIds: ["later", "milk"],
      });
      act(() => result.current.savePantryFood(savesOf.remove(later, milk())));
      expect(rows()).toEqual([SALT]);
      await settled();
    });

    it("refuses what folds into more than an entry holds, sending nothing", async () => {
      const held = [milk({ amount: PANTRY_AMOUNT_MAX }), { ...later, amount: PANTRY_AMOUNT_MAX }];

      queryClient.setQueryData(PANTRY_KEY, held);
      const platform = fakePlatformAdapter();
      const { result } = renderHook(() => usePantryMutations(), {
        wrapper: createTestWrapper(queryClient, platform),
      });

      await expect(
        act(() => result.current.addPantryIngredient(PICKED_MILK, "milk", FRIDAY))
      ).resolves.toBeNull();
      expect(platform.toast.show).toHaveBeenCalledTimes(1);
      act(() => result.current.savePantryFood(savesOf.edit(later, { expiryDate: "2026-12-18" })));
      expect(platform.showError).toHaveBeenCalledTimes(1);
      expect(rows()).toBe(held);
      expect(sent.addFood).not.toHaveBeenCalled();
      expect(sent.saveFood).not.toHaveBeenCalled();
    });

    it("leaves a Pantry not read yet to its first read", async () => {
      const land = readUnderWay(queryClient, PANTRY_KEY, [SALT]);
      const { result } = render();
      const answer = answerLater(sent.addFood);

      act(() => void result.current.addPantryIngredient("bread"));
      expect(queryClient.getQueryData(PANTRY_KEY)).toBeUndefined();
      await land();
      expect(rows()).toEqual([SALT]);
      // Begun before the bread was stored, so it is read again.
      await act(async () => answer.resolve(storedAs({ id: "bread", name: "bread" })));
      await settled();
      expect(isInvalidated()).toBe(true);
    });

    describe("one at a time", () => {
      /** Every procedure answered by `server`, whose answer to the next add waits for the test. */
      const answerFrom = (server: ReturnType<typeof fakePantryServer>) => {
        const gate = Promise.withResolvers<void>();

        sent.addFood.mockImplementation((input) => server.addFood(input));
        sent.addFood.mockImplementationOnce((input) =>
          gate.promise.then(() => server.addFood(input))
        );
        sent.saveFood.mockImplementation((input) => server.saveFood(input));

        return gate.resolve;
      };
      const stockOf = (held: readonly PantryIngredientDto[]) =>
        held.map(({ id, amount, expiryDate, runOut, version }) => ({
          id,
          amount,
          expiryDate,
          runOut,
          version,
        }));

      it.each<[string, PantryIngredientDto[]]>([
        ["added", []],
        ["restocked", [milk({ runOut: true, expiryDate: null })]],
      ])("edits a food just %s after its add, keeping the date", async (_, held) => {
        queryClient.setQueryData(PANTRY_KEY, held);
        const server = fakePantryServer(held);
        const answer = answerFrom(server);
        const { result } = renderMember();

        act(() => void result.current.addPantryIngredient(PICKED_MILK, "milk", { amount: 2 }));
        act(() =>
          result.current.savePantryFood(savesOf.edit(rows()[0]!, { expiryDate: "2026-12-24" }))
        );
        expect(sent.saveFood).not.toHaveBeenCalled();
        await act(async () => answer());
        await settled();

        expect(server.rows()).toMatchObject([{ amount: 2, expiryDate: "2026-12-24" }]);
        expect(stockOf(rows())).toEqual(stockOf(server.rows()));
        expect(isInvalidated()).toBe(true);
      });

      it.each<[string, (added: PantryIngredientDto) => PantryFoodSaveInput]>([
        ["an edit", (added) => savesOf.edit(added, { amount: 9 })],
        ["a use-up", savesOf.useUp],
        ["a removal", (added) => savesOf.remove(added)],
      ])("%s of an add the server folded elsewhere is refused, and said so", async (_, saved) => {
        queryClient.setQueryData(PANTRY_KEY, [milk()]);
        const server = fakePantryServer([milk()], { halfvolle: "i-milk" });
        const answer = answerFrom(server);
        const platform = fakePlatformAdapter();
        const { result } = renderHook(() => usePantryMutations(), {
          wrapper: createTestWrapper(queryClient, platform),
        });

        act(() => void result.current.addPantryIngredient("halfvolle", "halfvolle", FRIDAY));
        act(() => result.current.savePantryFood(saved(rows().at(-1)!)));
        await act(async () => answer());
        await settled();

        expect(server.rows()).toEqual([milk({ amount: 3, version: 5 })]);
        expect(platform.showError).toHaveBeenCalledWith(
          "common.changedElsewhere.title",
          expect.any(String)
        );
        expect(isInvalidated()).toBe(true);
      });

      it.each<[string, object]>([
        ["folded", { amount: 2 }],
        ["left unchanged", {}],
      ])("keeps the server's own row of an add shown as %s", async (_, stock) => {
        const bread = createMockPantryIngredient({
          id: "bread",
          ingredientId: "i-bread",
          name: "bread",
          amount: 1,
        });

        queryClient.setQueryData(PANTRY_KEY, [bread]);
        // A housemate threw the bread away: the server makes a row of its own.
        const server = fakePantryServer([]);
        const answer = answerFrom(server);
        const { result } = render();

        act(() => void result.current.addPantryIngredient("bread", "bread", stock));
        await vi.waitFor(() => expect(sent.addFood).toHaveBeenCalled());
        const [{ id }] = sent.addFood.mock.calls[0] as [{ id: string }];

        // It is announced before the add is answered.
        queryClient.setQueryData<PantryIngredientDto[]>(PANTRY_KEY, (prev) => [
          ...prev!,
          { ...bread, id },
        ]);
        await act(async () => answer());
        await settled();

        expect(server.rows().map((row) => row.id)).toEqual([id]);
        expect(rows().map((row) => row.id)).toContain(id);
        expect(isInvalidated()).toBe(true);
      });
    });

    describe("a refused write", () => {
      const refuse = (send: typeof sent.addFood) =>
        send.mockRejectedValueOnce(new Error("forbidden"));

      it.each<[string, () => unknown, (m: ReturnType<typeof usePantryMutations>) => unknown]>([
        [
          "add",
          () => refuse(sent.addFood),
          (m) => m.addPantryIngredient(PICKED_MILK, "milk", FRIDAY),
        ],
        [
          "save",
          () => refuse(sent.saveFood),
          (m) => m.savePantryFood(savesOf.edit(milk(), { expiryDate: "2026-12-22" })),
        ],
      ])("reads the Pantry again after a refused %s", async (_, refused, write) => {
        queryClient.setQueryData(PANTRY_KEY, [milk(), SALT, later]);
        const { result } = render();

        refused();
        await act(async () => {
          await write(result.current);
        });
        await settled();

        expect(isInvalidated()).toBe(true);
      });

      it("reads the Pantry again when a later write built on the refused one", async () => {
        queryClient.setQueryData(PANTRY_KEY, [milk()]);
        const { result } = render();

        refuse(sent.saveFood);
        sent.addFood.mockResolvedValueOnce(storedAs(milk({ version: 5 })));
        act(() => result.current.savePantryFood(savesOf.edit(milk(), { amount: 8 })));
        act(() => void result.current.addPantryIngredient(PICKED_MILK, "milk", FRIDAY));
        await settled();

        expect(isInvalidated()).toBe(true);
      });

      /** Adds of 2 l then 3 l of milk; the first is refused, the second waits Queued. */
      const refuseFirstOfTwo = async (between = () => {}) => {
        const { result } = render();
        const refused = answerLater(sent.addFood);
        const queued = answerLater(sent.addFood);

        act(() => {
          void result.current.addPantryIngredient(PICKED_MILK, "milk", FRIDAY);
          void result.current.addPantryIngredient(PICKED_MILK, "milk", { ...FRIDAY, amount: 3 });
        });
        act(between);
        await act(async () => refused.reject(new Error("forbidden")));
        await vi.waitFor(() => expect(sent.addFood).toHaveBeenCalledTimes(2));
        await act(async () => queued.reject(new TypeError("Failed to fetch")));
        await settled();
      };

      it("shows the stock without a refused add, with a later add still waiting on it", async () => {
        queryClient.setQueryData(PANTRY_KEY, [milk()]);
        await refuseFirstOfTwo();

        expect(rows()).toMatchObject([{ id: "milk", amount: 4, version: 5 }]);
      });

      it("shows a later add of a food a refused add put in under the later add's own id", async () => {
        queryClient.setQueryData(PANTRY_KEY, []);
        await refuseFirstOfTwo();
        const [, [{ id }]] = sent.addFood.mock.calls as [unknown, [{ id: string }]];

        expect(rows()).toMatchObject([{ id, amount: 3, version: 1 }]);
      });

      it("keeps a housemate's change announced while a refused add was on its way", async () => {
        queryClient.setQueryData(PANTRY_KEY, [milk()]);
        const { result: cache } = renderHook(() => usePantryCache(), {
          wrapper: createTestWrapper(queryClient),
        });

        await refuseFirstOfTwo(() =>
          cache.current.merge({ entries: [milk({ amount: 8, version: 5 })] })
        );

        expect(rows()).toMatchObject([{ id: "milk", amount: 11, version: 6 }]);
      });

      it.each([
        ["refused", (save: ReturnType<typeof answerLater>) => save.reject(new Error("forbidden"))],
        [
          "answered stale",
          (save: ReturnType<typeof answerLater>) =>
            save.resolve({ success: true, stale: true, removedIds: [] }),
        ],
      ])(
        "shows the stock without a save %s, with a later add still waiting on it",
        async (_, end) => {
          queryClient.setQueryData(PANTRY_KEY, [milk()]);
          const { result } = render();
          const save = answerLater(sent.saveFood);
          const queued = answerLater(sent.addFood);

          act(() => result.current.savePantryFood(savesOf.edit(milk(), { amount: 5 })));
          act(
            () =>
              void result.current.addPantryIngredient(PICKED_MILK, "milk", { ...FRIDAY, amount: 3 })
          );
          await act(async () => end(save));
          await vi.waitFor(() => expect(sent.addFood).toHaveBeenCalledOnce());
          await act(async () => queued.reject(new TypeError("Failed to fetch")));
          await settled();

          expect(rows()).toMatchObject([{ id: "milk", amount: 4 }]);
        }
      );

      it("puts nothing back once the reader changed household", async () => {
        const setHousehold = (id: string) =>
          queryClient.setQueryData<unknown>(householdQueryKey(), { household: { id } });

        setHousehold("h1");
        queryClient.setQueryData(PANTRY_KEY, [milk()]);
        const { result } = render();
        const answer = answerLater(sent.saveFood);

        act(() => result.current.savePantryFood(savesOf.remove(milk())));
        setHousehold("h2");
        queryClient.setQueryData(PANTRY_KEY, [SALT]);
        await act(async () => answer.reject(new Error("other household")));
        await settled();

        expect(rows()).toEqual([SALT]);
      });
    });
  });
});
