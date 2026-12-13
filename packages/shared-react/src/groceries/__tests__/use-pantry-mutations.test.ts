import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { PantryIngredientDto } from "@norish/shared/contracts";
import {
  isUnsyncedPantryItem,
  mergePantryAdded,
  usePantryMutations,
} from "@norish/shared-react/groceries";
import {
  createTestQueryClient,
  createTestWrapper,
  fakePlatformAdapter,
} from "@norish/shared-react/platform/testing";
import { BASE_SPELLING_RULES } from "@norish/shared/lib/spelling-keys";

import { READER as MEMBER } from "../../reader/__tests__/test-utils";
import { createMockPantryIngredient } from "./test-utils";

/** The Pantry list's key, as the mocked `pantry.list` gives it. */
const PANTRY_KEY = vi.hoisted(() => ["pantry", "list"]);

/** What each procedure is sent; a test answers or refuses it by its implementation. */
const sent = vi.hoisted(() => ({
  add: vi.fn(),
  edit: vi.fn(),
  markUsedUp: vi.fn(),
  remove: vi.fn(),
}));

vi.mock("../../config", () => ({ useSpellingRules: () => BASE_SPELLING_RULES }));
vi.mock("../../reader/use-today", () => ({ useToday: () => "2026-12-13" }));

vi.mock("../../trpc", () => {
  /** A procedure's mutation options as tRPC builds them: the caller's own, and its send. */
  const procedure = (mutationFn: (input: unknown) => unknown) => ({
    mutationOptions: (options?: object) => ({ ...options, mutationFn }),
  });

  return {
    useTRPC: () => ({
      pantry: {
        list: { queryKey: () => PANTRY_KEY },
        add: procedure(sent.add),
        edit: procedure(sent.edit),
        markUsedUp: procedure(sent.markUsedUp),
        remove: procedure(sent.remove),
      },
    }),
  };
});

const SALT = createMockPantryIngredient({ id: "salt", ingredientId: "i-salt", name: "Salt" });
const PICKED_SALT = { ingredientId: "i-salt", name: "Salt", ancestorIds: [], localeNames: {} };

/** Answers the next send of a procedure when the test says, the way a slow server does. */
function answerLater(send: typeof sent.add) {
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
    const first = answerLater(sent.add);
    const second = answerLater(sent.add);
    const answers: string[] = [];

    act(() => {
      void result.current.addPantryIngredient("Salt").then((id) => answers.push(`salt ${id}`));
    });
    act(() => {
      void result.current.addPantryIngredient("Pepper").then((id) => answers.push(`pepper ${id}`));
    });
    // The household already kept salt: the server answers with that item's id.
    await act(async () => first.resolve("kept-salt"));
    await act(async () => second.resolve((sent.add.mock.calls[1]![0] as { id: string }).id));
    await settled();

    expect(answers).toEqual(["salt kept-salt", expect.stringMatching(/^pepper /)]);
    // The tentative salt row is that item now, until the Pantry is read again; pepper's stays.
    expect(rows().map((row) => [row.name, row.id])).toEqual([
      ["Salt", "kept-salt"],
      ["Pepper", sent.add.mock.calls[1]![0].id],
    ]);
    expect(queryClient.getQueryState(PANTRY_KEY)?.isInvalidated).toBe(true);
  });

  it("keeps both of two overlapping adds when each is answered before its echo", async () => {
    queryClient.setQueryData(PANTRY_KEY, []);
    const { result } = render();
    const first = answerLater(sent.add);
    const second = answerLater(sent.add);

    act(() => void result.current.addPantryIngredient("Salt"));
    act(() => void result.current.addPantryIngredient("Pepper"));
    await vi.waitFor(() => expect(sent.add).toHaveBeenCalledTimes(2));
    await act(async () => first.resolve((sent.add.mock.calls[0]![0] as { id: string }).id));
    await act(async () => second.resolve((sent.add.mock.calls[1]![0] as { id: string }).id));
    await settled();

    expect(
      queryClient.getQueryData<PantryIngredientDto[]>(PANTRY_KEY)?.map((row) => row.name)
    ).toEqual(["Salt", "Pepper"]);
    expect(queryClient.getQueryState(PANTRY_KEY)?.isInvalidated).toBe(false);
  });

  it("marks an answered add synced as the member, so it opens without its echo", async () => {
    queryClient.setQueryData(PANTRY_KEY, []);
    const { result } = renderMember();

    sent.add.mockImplementationOnce((input: { id: string }) => input.id);
    await act(async () => {
      await result.current.addPantryIngredient(PICKED_SALT);
    });
    await settled();

    const [row] = queryClient.getQueryData<PantryIngredientDto[]>(PANTRY_KEY) ?? [];

    expect(row?.userId).toBe(MEMBER.id);
    expect(isUnsyncedPantryItem(row!)).toBe(false);
  });

  it("leaves the synced row as it is when its echo arrives after the answer", async () => {
    queryClient.setQueryData(PANTRY_KEY, []);
    const { result } = renderMember();

    sent.add.mockImplementationOnce((input: { id: string }) => input.id);
    await act(async () => {
      await result.current.addPantryIngredient(PICKED_SALT);
    });
    await settled();

    const held = queryClient.getQueryData<PantryIngredientDto[]>(PANTRY_KEY)!;
    const echoed = mergePantryAdded(held, { ...held[0]! });

    expect(echoed).toBe(held);
  });

  it("keeps an add Queued in the Outbox on the list, under the id it was sent with", async () => {
    queryClient.setQueryData(PANTRY_KEY, []);
    const { result } = render();

    // Unreachable and admitted to the Outbox: the Queued signal.
    sent.add.mockRejectedValueOnce(new TypeError("Failed to fetch"));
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

    sent.add.mockRejectedValueOnce(new Error("forbidden"));
    sent.add.mockRejectedValueOnce(new Error("forbidden"));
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

  it("says nothing of an add Queued in the Outbox", async () => {
    queryClient.setQueryData(PANTRY_KEY, []);
    const platform = fakePlatformAdapter();
    const { result } = renderHook(() => usePantryMutations(), {
      wrapper: createTestWrapper(queryClient, platform),
    });

    sent.add.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    await act(async () => {
      await result.current.addPantryIngredient("Salt", "Salt");
    });

    expect(platform.toast.show).not.toHaveBeenCalled();
  });

  it("reads the Pantry again when the earlier of two removals that overlap fails", async () => {
    queryClient.setQueryData(PANTRY_KEY, [SALT]);
    const { result } = render();
    const first = answerLater(sent.remove);
    const second = answerLater(sent.remove);

    act(() => result.current.removePantryFood("salt"));
    act(() => result.current.removePantryFood("pepper"));
    await act(async () => second.resolve(undefined));
    await act(async () => first.reject(new Error("Version conflict")));
    await settled();

    expect(queryClient.getQueryState(PANTRY_KEY)?.isInvalidated).toBe(true);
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

      sent.add.mockResolvedValueOnce("milk");
      let id: string | null = null;

      await act(async () => {
        id = await result.current.addPantryIngredient(PICKED_MILK, "milk", FRIDAY);
      });
      await settled();

      expect(id).toBe("milk");
      expect(sent.add.mock.calls[0]![0]).toMatchObject({ ingredientId: "i-milk", ...FRIDAY });
      expect(rows()).toEqual([milk({ amount: 3, version: 5 })]);
      expect(isInvalidated()).toBe(false);
    });

    it("folds two typed adds in a row into one entry, whose versions match the server's", async () => {
      queryClient.setQueryData(PANTRY_KEY, []);
      const { result } = render();
      const answers = [answerLater(sent.add), answerLater(sent.add)];

      act(() => void result.current.addPantryIngredient("bread", "bread", { amount: 2 }));
      act(() => void result.current.addPantryIngredient("Bread", "Bread", { amount: 1 }));
      expect(rows()).toMatchObject([{ name: "bread", amount: 3, version: 2 }]);

      const [{ id }] = rows() as [PantryIngredientDto];

      await act(async () => answers.forEach((answer) => answer.resolve(id)));
      await settled();
      expect(rows()).toMatchObject([{ id, amount: 3, version: 2 }]);
      expect(isInvalidated()).toBe(false);
    });

    it("restocks a run-out food under its id", () => {
      queryClient.setQueryData(PANTRY_KEY, [milk({ runOut: true, expiryDate: null })]);
      const { result } = render();

      answerLater(sent.add);
      act(() => void result.current.addPantryIngredient(PICKED_MILK, "milk", FRIDAY));

      expect(rows()).toEqual([milk({ ...FRIDAY, version: 5 })]);
    });

    it("drops the tentative row of an add the server folded elsewhere, and reads again", async () => {
      queryClient.setQueryData(PANTRY_KEY, [milk()]);
      const { result } = render();

      // "halfvolle" is a spelling of milk only the server knows.
      sent.add.mockResolvedValueOnce("milk");
      await act(async () => {
        await result.current.addPantryIngredient("halfvolle", "halfvolle", FRIDAY);
      });
      await settled();

      expect(rows()).toEqual([milk()]);
      expect(isInvalidated()).toBe(true);
    });

    it("edits at the version held, folding into the entry it then matches", async () => {
      queryClient.setQueryData(PANTRY_KEY, [milk(), later]);
      const { result } = render();

      sent.edit.mockResolvedValue({ success: true, stale: false, id: "milk" });
      act(() => result.current.editPantryIngredient("milk", { amount: 5 }));
      act(() => result.current.editPantryIngredient("later", { expiryDate: "2026-12-18" }));
      expect(rows()).toEqual([milk({ amount: 6, version: 6 })]);
      await settled();

      expect(sent.edit.mock.calls.map(([input]) => input)).toEqual([
        { id: "milk", version: 4, amount: 5 },
        { id: "later", version: 1, expiryDate: "2026-12-18" },
      ]);
      expect(isInvalidated()).toBe(false);
    });

    it("uses up an entry of several, then leaves the last as run out", async () => {
      queryClient.setQueryData(PANTRY_KEY, [milk(), later]);
      const { result } = render();

      sent.markUsedUp.mockResolvedValueOnce({ success: true, stale: false, id: null });
      sent.markUsedUp.mockResolvedValueOnce({ success: true, stale: false, id: "later" });
      act(() => result.current.markPantryIngredientUsedUp("milk"));
      expect(rows()).toEqual([later]);
      act(() => result.current.markPantryIngredientUsedUp("later"));
      expect(rows()).toEqual([{ ...later, runOut: true, expiryDate: null, version: 2 }]);
      await settled();

      expect(sent.markUsedUp.mock.calls.map(([input]) => input)).toEqual([
        { id: "milk", version: 4 },
        { id: "later", version: 1 },
      ]);
      expect(isInvalidated()).toBe(false);
    });

    it.each([
      ["refused as stale", { success: true, stale: true, id: null }],
      ["that left another entry than shown", { success: true, stale: false, id: "other" }],
    ])("reads the Pantry again after an edit %s", async (_, answer) => {
      queryClient.setQueryData(PANTRY_KEY, [milk()]);
      const { result } = render();

      sent.edit.mockResolvedValueOnce(answer);
      act(() => result.current.editPantryIngredient("milk", { amount: 5 }));
      await settled();

      expect(isInvalidated()).toBe(true);
    });

    it("keeps an edit Queued in the Outbox", async () => {
      queryClient.setQueryData(PANTRY_KEY, [milk()]);
      const { result } = render();

      sent.edit.mockRejectedValueOnce(new TypeError("Failed to fetch"));
      act(() => result.current.editPantryIngredient("milk", { amount: 5 }));
      await settled();

      expect(rows()).toEqual([milk({ amount: 5, version: 5 })]);
      expect(isInvalidated()).toBe(false);
    });

    it("takes every entry of a food out, and no other food", async () => {
      queryClient.setQueryData(PANTRY_KEY, [milk(), SALT, later]);
      const { result } = render();

      sent.remove.mockResolvedValueOnce("later");
      act(() => result.current.removePantryFood("later"));
      expect(rows()).toEqual([SALT]);
      await settled();
      expect(sent.remove.mock.calls[0]![0]).toEqual({ id: "later" });
    });
  });
});
