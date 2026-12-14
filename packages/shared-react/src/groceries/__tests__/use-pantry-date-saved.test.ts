import { act, renderHook } from "@testing-library/react";
import { TRPCClientError } from "@trpc/client";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { usePantryDateSaved, usePantryMutations } from "@norish/shared-react/groceries";
import { createTestQueryClient, createTestWrapper } from "@norish/shared-react/platform/testing";
import { BASE_SPELLING_RULES } from "@norish/shared/lib/spelling-keys";

import { keyOf, resetTRPCFake, serveTRPC } from "../../trpc/testing";
import { createMockPantryIngredient, savesOf } from "./test-utils";

vi.mock("../../trpc", async () => (await import("../../trpc/testing")).mockTRPC());
vi.mock("../../config", () => ({
  useSpellingRules: () => BASE_SPELLING_RULES,
  useUnitsQuery: () => ({ units: {} }),
}));

const MILK = createMockPantryIngredient({ id: "milk", name: "milk" });
const DATED = { expiryDate: "2099-12-18" };

describe("usePantryDateSaved", () => {
  const saved = vi.fn();

  /** The Pantry's writes beside the hook, over a server that answers each write with `answer`. */
  function render(answer: () => Promise<unknown>) {
    const queryClient = createTestQueryClient();

    queryClient.setQueryData(keyOf("pantry.entries"), [MILK]);
    serveTRPC((path) => (path === "pantry.entries" ? Promise.resolve([MILK]) : answer()));
    const { result } = renderHook(
      () => {
        usePantryDateSaved(saved);

        return usePantryMutations();
      },
      { wrapper: createTestWrapper(queryClient) }
    );

    return async (write: (pantry: typeof result.current) => unknown) => {
      await act(async () => void write(result.current));
      await act(() => vi.waitFor(() => expect(queryClient.isMutating()).toBe(0)));
    };
  }

  beforeEach(() => {
    resetTRPCFake();
    saved.mockClear();
  });

  it("hears a dated add and a dated edit stored online, and no undated one", async () => {
    const add = render(async () => ({ entries: [], removedIds: [] }));

    await add((pantry) => pantry.addPantryIngredient("salt"));
    expect(saved).not.toHaveBeenCalled();
    await add((pantry) => pantry.addPantryIngredient("bread", undefined, DATED));
    expect(saved).toHaveBeenCalledTimes(1);

    const edit = render(async () => ({ success: true, stale: false, removedIds: [] }));

    await edit((pantry) => pantry.savePantryFood(savesOf.edit(MILK, DATED)));
    expect(saved).toHaveBeenCalledTimes(2);
    await edit((pantry) => pantry.savePantryFood(savesOf.useUp(MILK)));
    expect(saved).toHaveBeenCalledTimes(2);
    await edit((pantry) =>
      pantry.savePantryFood({ id: "milk", entries: [], restock: { id: "new", ...DATED } })
    );
    expect(saved).toHaveBeenCalledTimes(3);
  });

  it("hears a dated save that is Queued Offline", async () => {
    const write = render(() =>
      Promise.reject(TRPCClientError.from(new TypeError("Failed to fetch")))
    );

    await write((pantry) => pantry.addPantryIngredient("bread", undefined, DATED));
    expect(saved).toHaveBeenCalledTimes(1);
  });

  it("ignores an edit refused as stale and a save that failed", async () => {
    const stale = render(async () => ({ success: true, stale: true, removedIds: [] }));

    await stale((pantry) => pantry.savePantryFood(savesOf.edit(MILK, DATED)));
    const failed = render(() => Promise.reject(new Error("refused")));

    await failed((pantry) => pantry.savePantryFood(savesOf.edit(MILK, DATED)));
    expect(saved).not.toHaveBeenCalled();
  });
});
