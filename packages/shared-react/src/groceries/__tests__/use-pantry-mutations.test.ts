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

import { READER as MEMBER } from "../../reader/__tests__/test-utils";
import { createMockPantryIngredient } from "./test-utils";

/** The Pantry list's key, as the mocked `pantry.list` gives it. */
const PANTRY_KEY = vi.hoisted(() => ["pantry", "list"]);

/** What each procedure is sent; a test answers or refuses it by its implementation. */
const sent = vi.hoisted(() => ({ add: vi.fn(), remove: vi.fn() }));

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
    sent.add.mockReset();
    sent.remove.mockReset();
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
    // The tentative salt row went, as its answer said; pepper's stays.
    expect(
      queryClient.getQueryData<PantryIngredientDto[]>(PANTRY_KEY)?.map((row) => row.name)
    ).toEqual(["Pepper"]);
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

    act(() => result.current.removePantryIngredient("salt"));
    act(() => result.current.removePantryIngredient("pepper"));
    await act(async () => second.resolve(undefined));
    await act(async () => first.reject(new Error("Version conflict")));
    await settled();

    expect(queryClient.getQueryState(PANTRY_KEY)?.isInvalidated).toBe(true);
  });
});
