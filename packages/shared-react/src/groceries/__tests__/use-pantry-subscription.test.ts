/** The Pantry's events over the cached list: each lands once, in whatever order it arrives. */
import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { PantryIngredientDto } from "@norish/shared/contracts";
import { createTestQueryClient, createTestWrapper } from "@norish/shared-react/platform/testing";

import { usePantrySubscription } from "../use-pantry-subscription";
import { createMockPantryIngredient } from "./test-utils";

const PANTRY_KEY = vi.hoisted(() => ["pantry", "list"]);
const deliver = vi.hoisted(() => ({}) as Record<string, (payload: unknown) => void>);

vi.mock("../../realtime", () => ({
  useKeepsCurrent: () => undefined,
  useRealtimeSubscription: (event: string, { onEvent }: { onEvent: (p: unknown) => void }) => {
    deliver[event] = onEvent;
  },
}));
vi.mock("../../trpc", () => {
  const path = (key: string) => ({
    pathKey: () => [key],
    pathFilter: () => ({ queryKey: [key] }),
  });

  return {
    useTRPC: () => ({
      pantry: {
        list: { queryKey: () => PANTRY_KEY },
        suggestions: { queryKey: () => ["pantry", "suggestions"] },
        onAdded: "added",
        onUpdated: "updated",
        onRemoved: "removed",
      },
      library: { list: path("library") },
      cookbooks: { recipes: path("cookbooks") },
    }),
  };
});

const MILK = createMockPantryIngredient({ id: "milk", name: "milk", amount: 1 });
const MORE = { ...MILK, amount: 3, version: 2 };
const added = { event: "added", payload: { item: MILK } };
const updated = { event: "updated", payload: { item: MORE } };
const removed = { event: "removed", payload: { itemId: "milk" } };

describe("usePantrySubscription", () => {
  const queryClient = { current: createTestQueryClient() };

  beforeEach(() => {
    queryClient.current = createTestQueryClient();
    queryClient.current.setQueryData(PANTRY_KEY, []);
    renderHook(() => usePantrySubscription(), { wrapper: createTestWrapper(queryClient.current) });
  });

  it.each([
    ["an add twice", [added, added], [MILK]],
    ["an update twice", [added, updated, updated], [MORE]],
    ["an add after its update", [added, updated, added], [MORE]],
    ["an add and an update after the removal", [added, removed, added, updated], []],
    ["a removal before its add", [removed, added], []],
  ])("%s changes nothing more", (_, events, left) => {
    act(() => {
      for (const { event, payload } of events) deliver[event]!(payload);
    });

    expect(queryClient.current.getQueryData<PantryIngredientDto[]>(PANTRY_KEY)).toEqual(left);
  });
});
