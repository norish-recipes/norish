/** A food's step belongs to the household it opened in. */
import type { ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { pantryStock } from "@norish/shared/lib/pantry";
import { BASE_SPELLING_RULES } from "@norish/shared/lib/spelling-keys";

import { householdQueryKey } from "../../offline/household";
import { usePantryAddScreen } from "../use-pantry-add-screen";

vi.mock("../../trpc", async () => {
  const { householdQueryKey: key } = await import("../../offline/household");

  return {
    useTRPCClient: () => ({
      pantry: { readBarcode: { query: async () => ({ food: milk, amount: 1, unit: "l" }) } },
    }),
    useTRPC: () => ({
      households: { get: { queryOptions: () => ({ queryKey: key(), enabled: false }) } },
    }),
  };
});
vi.mock("../use-pantry-suggestions", () => ({
  usePantrySuggestions: () => ({ suggestions: [] }),
}));
vi.mock("../use-pantry-mutations", () => ({
  usePantryMutations: () => ({ addPantryIngredient: vi.fn() }),
}));
vi.mock("../../config", () => ({ useUnitsQuery: () => ({ units: {} }) }));
vi.mock("../../reader/use-today", () => ({ useToday: () => "2026-12-15" }));

const garlic = { ingredientId: "i-garlic", name: "garlic" };
const milk = { ingredientId: "i-milk", name: "milk" };
const MILK = "8718907412308";
const inHousehold = (client: QueryClient, id: string) =>
  client.setQueryData(householdQueryKey(), { household: { id, users: [] } });

async function switchTo(client: QueryClient, id: string) {
  // The query cache tells its readers on a timeout.
  await act(async () => {
    inHousehold(client, id);
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

function screen({ read = true } = {}) {
  const client = new QueryClient();

  if (read) inHousehold(client, "a");
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  const { result } = renderHook(() => usePantryAddScreen([], "en", BASE_SPELLING_RULES), {
    wrapper,
  });

  return { client, result };
}

describe("usePantryAddScreen across a household switch", () => {
  it("puts nothing on the new household's list from a step opened in the old one", async () => {
    const { client, result } = screen();
    const opened = result.current.openStep(garlic);

    if (!("step" in opened)) throw new Error("not a food step");
    const { step } = opened;

    await switchTo(client, "b");
    act(() => void result.current.finish(step, { ...pantryStock({}), amount: 2 }));

    expect(result.current.list.rows).toEqual([]);
  });

  it("keeps what was made before the household was read, and a switch then empties it", async () => {
    const { client, result } = screen({ read: false });

    act(() => result.current.toggle(garlic));
    act(() => result.current.field.setDraft("6 fresh fig"));
    act(() => void result.current.scanned([MILK], true));
    await act(async () => {});
    const opened = result.current.openStep(garlic);

    if (!opened || !("step" in opened)) throw new Error("not a food step");
    await switchTo(client, "a");
    expect(result.current.field).toMatchObject({ draft: "6 fresh fig", amount: 6 });
    expect(result.current.scanResults.map(({ name }) => name)).toEqual(["milk"]);
    act(() => void result.current.finish(opened.step, { ...pantryStock({}), amount: 2 }));
    expect(result.current.list.rows).toMatchObject([{ food: garlic, amount: 2 }, { code: MILK }]);

    act(() => result.current.field.setDraft("6 fresh fig"));
    await switchTo(client, "b");
    expect(result.current.field.draft).toBe("");
    expect(result.current.list.rows).toEqual([]);
    expect(result.current.scanResults).toEqual([]);
    act(() => void result.current.finish(opened.step, pantryStock({})));
    expect(result.current.list.rows).toEqual([]);
  });

  it("still takes a step opened after the switch", async () => {
    const { client, result } = screen();

    await switchTo(client, "b");
    const opened = result.current.openStep(garlic);

    if (!("step" in opened)) throw new Error("not a food step");
    const { step } = opened;

    act(() => void result.current.finish(step, pantryStock({})));
    expect(result.current.list.rows).toMatchObject([{ food: garlic }]);
  });

  it("leaves a tile drawn for the old household inert once the switch lands", () => {
    const { client, result } = screen();
    const drawn = result.current;

    // The switch lands before the screen draws the new household's tiles.
    inHousehold(client, "b");
    expect(drawn.openStep(garlic)).toBeNull();
    act(() => drawn.toggle(garlic));
    expect(result.current.list.rows).toEqual([]);
  });

  it("forgets the old household's scans: what was said, and the packs in view", async () => {
    const { client, result } = screen();

    act(() => void result.current.scanned([MILK], true));
    await act(async () => {});
    expect(result.current.scanResults.map(({ name }) => name)).toEqual(["milk"]);

    await switchTo(client, "b");
    expect(result.current.scanResults).toEqual([]);
    act(() => void result.current.scanned([MILK], true));
    await act(async () => {});
    expect(result.current.list.rows).toMatchObject([{ code: MILK }]);
    expect(result.current.scanResults.map(({ name }) => name)).toEqual(["milk"]);
  });
});
