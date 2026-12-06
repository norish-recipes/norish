import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  createTestQueryClient,
  createTestWrapper,
  fakePlatformAdapter,
} from "@norish/shared-react/platform/testing";

import { useReimportRecipe } from "../use-reimport-recipe";

type Handlers = { enabled?: boolean; onEvent: (payload: never) => void };

const mocked = vi.hoisted(() => ({
  reimport: vi.fn(),
  subscriptions: new Map<string, Handlers>(),
}));

vi.mock("../../trpc", () => ({
  useTRPC: () => ({
    recipes: {
      reimport: {
        mutationOptions: (options: Record<string, unknown>) => ({
          mutationKey: [["recipes", "reimport"]],
          mutationFn: (input: unknown) => mocked.reimport(input),
          ...options,
        }),
      },
      onUpdated: "onUpdated",
      onFailed: "onFailed",
    },
  }),
}));

vi.mock("../../realtime", () => ({
  useRealtimeSubscription: (procedure: string, handlers: Handlers) => {
    mocked.subscriptions.set(procedure, handlers);
  },
}));

/** Delivers an event to a subscription, as the transport would only while it is enabled. */
function deliver(procedure: string, payload: unknown) {
  const handlers = mocked.subscriptions.get(procedure);

  if (!handlers?.enabled) return;
  act(() => handlers.onEvent(payload as never));
}

describe("useReimportRecipe", () => {
  let adapter: ReturnType<typeof fakePlatformAdapter>;
  let queryClient: ReturnType<typeof createTestQueryClient>;

  beforeEach(() => {
    mocked.reimport.mockReset();
    mocked.subscriptions.clear();
    adapter = fakePlatformAdapter();
    queryClient = createTestQueryClient();
  });

  const render = () =>
    renderHook(() => useReimportRecipe("recipe-1"), {
      wrapper: createTestWrapper(queryClient, adapter),
    }).result;

  const started = async (result: ReturnType<typeof render>) => {
    mocked.reimport.mockResolvedValue({ status: "queued" });
    act(() => result.current.reimport());
    await vi.waitFor(() => expect(queryClient.isMutating()).toBe(0));
  };

  const titles = () => vi.mocked(adapter.toast.show).mock.calls.map(([toast]) => toast.title);

  it("asks the server to reimport this recipe and says it started", async () => {
    const result = render();

    await started(result);

    expect(mocked.reimport).toHaveBeenCalledWith({ recipeId: "recipe-1" });
    expect(titles()).toEqual(["recipes.reimport.started"]);
    expect(result.current.isReimporting).toBe(true);
  });

  it("listens only while a reimport is in flight", async () => {
    const result = render();

    expect(mocked.subscriptions.get("onUpdated")?.enabled).toBe(false);
    await started(result);
    expect(mocked.subscriptions.get("onUpdated")?.enabled).toBe(true);
  });

  it("finishes when this recipe arrives reimported", async () => {
    const result = render();

    await started(result);
    deliver("onUpdated", { recipe: { id: "recipe-1" }, source: "reimport" });

    expect(result.current.isReimporting).toBe(false);
    expect(titles()).toEqual(["recipes.reimport.started", "recipes.reimport.done"]);
  });

  it("keeps waiting through another recipe's update or this one's ordinary update", async () => {
    const result = render();

    await started(result);
    deliver("onUpdated", { recipe: { id: "recipe-2" }, source: "reimport" });
    deliver("onUpdated", { recipe: { id: "recipe-1" } });
    deliver("onUpdated", { recipe: { id: "recipe-1" }, source: "enrichment" });

    expect(result.current.isReimporting).toBe(true);
    expect(titles()).toEqual(["recipes.reimport.started"]);
  });

  it("stops waiting when this recipe's reimport fails", async () => {
    const result = render();

    await started(result);
    deliver("onFailed", { recipeId: "recipe-2", reason: "x" });
    expect(result.current.isReimporting).toBe(true);

    deliver("onFailed", { recipeId: "recipe-1", reason: "x" });
    expect(result.current.isReimporting).toBe(false);
  });

  it("says so when the server refuses the reimport", async () => {
    mocked.reimport.mockRejectedValue(new Error("no url"));
    const result = render();

    act(() => result.current.reimport());
    await vi.waitFor(() => expect(queryClient.isMutating()).toBe(0));

    expect(result.current.isReimporting).toBe(false);
    expect(titles()).toEqual(["recipes.reimport.failed"]);
  });
});
