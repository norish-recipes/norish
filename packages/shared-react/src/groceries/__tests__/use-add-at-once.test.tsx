/** Adding a planned recipe's groceries without showing the panel. */
import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { UnitsMap } from "@norish/config/zod/server-config";
import {
  createTestQueryClient,
  createTestWrapper,
  fakePlatformAdapter,
} from "@norish/shared-react/platform/testing";
import { foodsToBuy } from "@norish/shared/lib/line-foods";

import { useAddAtOnce } from "../use-add-at-once";
import { createMockPantryIngredient } from "./test-utils";

const state = vi.hoisted(() => ({
  pantry: [] as unknown[],
  loading: false,
  fetching: false,
  unavailable: false,
  lines: [] as never[],
  linesReady: true,
  create: undefined as unknown as ReturnType<typeof vi.fn>,
}));

vi.mock("../../config", async () => {
  const { spellingRules } = await import("@norish/shared/lib/spelling-keys");
  const units = (await import("@norish/config/units.default.json")).default;

  return { useSpellingRules: () => spellingRules(units as UnitsMap) };
});
vi.mock("../use-groceries-mutations", () => ({
  useGroceriesMutations: () => ({ createGroceriesFromData: state.create }),
}));
vi.mock("../use-pantry-mutations", () => ({
  usePantryMutations: () => ({ addPantryIngredient: vi.fn() }),
}));
vi.mock("../use-pantry-query", () => ({
  usePantryQuery: () => ({
    items: state.pantry,
    isLoading: state.loading,
    isFetching: state.fetching,
    isUnavailable: state.unavailable,
  }),
}));
const line = (id: string, name: string, ingredientId: string | null = `i-${name}`) => ({
  id,
  ingredientId,
  ingredientName: name,
  amount: 1,
  unit: null,
  systemUsed: "metric",
  order: 0,
});

const kept = (name: string) =>
  createMockPantryIngredient({ id: `p-${name}`, ingredientId: `i-${name}`, name });

const addedNames = () =>
  (state.create.mock.calls[0]?.[0] ?? []).map((added: { name: string }) => added.name);

function run(onOpenChange = vi.fn(), onDone = vi.fn(), quiet = false) {
  const adapter = fakePlatformAdapter();
  const wrapper = createTestWrapper(createTestQueryClient(), adapter);
  const view = renderHook(
    () =>
      useAddAtOnce({
        lines: foodsToBuy(state.lines).map((food) => ({ ...food, amount: food.amount ?? null })),
        linesReady: state.linesReady,
        quiet,
        onOpenChange,
        onDone,
      }),
    { wrapper }
  );

  return { ...view, onOpenChange, onDone, toast: adapter.toast };
}

describe("useAddAtOnce", () => {
  beforeEach(() => {
    state.create = vi.fn(async () => undefined);
    state.pantry = [kept("olive oil"), kept("salt")];
    state.loading = false;
    state.fetching = false;
    state.unavailable = false;
    state.linesReady = true;
    state.lines = [
      line("l-oil", "olive oil"),
      line("l-chicken", "chicken breast"),
      line("l-salt", "salt"),
    ];
  });

  it("buys expired and run-out foods at once", async () => {
    state.pantry = [
      { ...kept("olive oil"), runOut: true },
      { ...kept("salt"), expiryDate: "2000-01-01" },
    ];
    await act(async () => {
      run();
    });
    expect(addedNames()).toEqual(["olive oil", "chicken breast", "salt"]);
  });

  it("adds what is to buy, then closes", async () => {
    let view!: ReturnType<typeof run>;

    await act(async () => {
      view = run();
    });

    expect(addedNames()).toEqual(["chicken breast"]);
    expect(view.onDone).toHaveBeenCalledTimes(1);
    expect(view.onOpenChange).toHaveBeenCalledWith(false);
    expect(view.onOpenChange).not.toHaveBeenCalledWith(true);
  });

  it("leaves the planned toast up: says nothing where it is shown, but still says it failed", async () => {
    let view!: ReturnType<typeof run>;

    await act(async () => void (view = run()));
    expect(view.toast.show).toHaveBeenCalledTimes(1);

    await act(async () => void (view = run(vi.fn(), vi.fn(), true)));
    expect(state.create).toHaveBeenCalledTimes(2);
    expect(view.toast.show).not.toHaveBeenCalled();

    state.create = vi.fn(async () => Promise.reject(new Error("no")));
    await act(async () => void (view = run(vi.fn(), vi.fn(), true)));
    expect(view.toast.show).toHaveBeenCalledExactlyOnceWith({
      severity: "warning",
      title: "groceries.panel.ingredientsFailed",
    });
  });

  it("waits for the Pantry before deciding what to buy", async () => {
    state.loading = true;
    const { rerender, onOpenChange } = run();

    expect(state.create).not.toHaveBeenCalled();

    state.loading = false;
    await act(async () => rerender());

    expect(state.create).toHaveBeenCalledTimes(1);
    expect(addedNames()).toEqual(["chicken breast"]);
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("waits for the recipe to answer", async () => {
    state.linesReady = false;
    const { rerender, onOpenChange } = run();

    await act(async () => {});
    expect(onOpenChange).not.toHaveBeenCalled();

    state.linesReady = true;
    await act(async () => rerender());

    expect(addedNames()).toEqual(["chicken breast"]);
  });

  it("decides from the Pantry read again, not from a cached copy", async () => {
    // The cached copy predates a housemate keeping the chicken breast.
    state.fetching = true;
    const { rerender, onOpenChange } = run();

    await act(async () => {});
    expect(state.create).not.toHaveBeenCalled();

    state.pantry = [...state.pantry, kept("chicken breast")];
    state.fetching = false;
    await act(async () => rerender());

    expect(state.create).not.toHaveBeenCalled();
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("opens the panel instead when the Pantry cannot be read", async () => {
    state.pantry = [];
    state.unavailable = true;
    let view!: ReturnType<typeof run>;

    await act(async () => {
      view = run();
    });

    expect(state.create).not.toHaveBeenCalled();
    expect(view.onOpenChange).toHaveBeenCalledWith(true);
  });

  it("decides once, whatever the Pantry says afterwards", async () => {
    state.unavailable = true;
    const { rerender } = run();

    await act(async () => {});
    state.unavailable = false;
    await act(async () => rerender());
    await act(async () => rerender());

    expect(state.create).not.toHaveBeenCalled();
  });

  it("adds nothing, and closes, when the Pantry holds every line", async () => {
    state.pantry = [kept("olive oil"), kept("chicken breast"), kept("salt")];
    let view!: ReturnType<typeof run>;

    await act(async () => {
      view = run();
    });

    expect(state.create).not.toHaveBeenCalled();
    expect(view.onOpenChange).toHaveBeenCalledWith(false);
  });
});
