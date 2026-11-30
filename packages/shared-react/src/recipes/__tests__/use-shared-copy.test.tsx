import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  createTestQueryClient,
  createTestWrapper,
  fakePlatformAdapter,
  sendRateLimited,
} from "@norish/shared-react/platform/testing";
import { useSharedCopy } from "@norish/shared-react/recipes";

import { failCall, keyOf, resetTRPCFake, serveTRPC } from "../../trpc/testing";

vi.mock("../../trpc", async () => (await import("../../trpc/testing")).mockTRPC());

const COPY_ID = "123e4567-e89b-12d3-a456-426614174020";
const view = (kind: "recipe" | "cookbook" | "plannedRecipe", id: string | null, date?: string) => ({
  kind,
  copy: { saved: id ? { kind, id, ...(date && { date }) } : null },
});

describe("useSharedCopy", () => {
  let queryClient: ReturnType<typeof createTestQueryClient>;
  let adapter: ReturnType<typeof fakePlatformAdapter>;

  const render = (cached: unknown) => {
    queryClient.setQueryData(keyOf("shareLinks.getShared", { token: "t" }), cached);

    return renderHook(() => useSharedCopy({ token: "t" }), {
      wrapper: createTestWrapper(queryClient, adapter),
    }).result;
  };

  beforeEach(() => {
    resetTRPCFake();
    queryClient = createTestQueryClient();
    adapter = fakePlatformAdapter();
  });

  it("says only that the cookbook was not saved when a save fails", async () => {
    const result = render(view("cookbook", null));

    act(() => result.current.press(vi.fn()));
    await failCall("shareLinks.save");

    await waitFor(() =>
      expect(adapter.toast.show).toHaveBeenCalledWith({
        severity: "danger",
        title: "recipes.savedCopy.cookbookNotSaved",
      })
    );
    expect(adapter.showError).not.toHaveBeenCalled();
  });

  it("says only that the demo's limit is reached when a rate-limited save fails", async () => {
    serveTRPC(async (path) =>
      path === "shareLinks.save" ? sendRateLimited(path) : view("cookbook", null)
    );
    const result = render(view("cookbook", null));

    act(() => result.current.press(vi.fn()));

    await waitFor(() => expect(result.current.isPending).toBe(false));
    expect(adapter.toast.show).toHaveBeenCalledExactlyOnceWith({
      severity: "danger",
      title: "common.errors.demoRateLimited",
    });
  });

  it("opens the copy only while the server still has it, else offers Save again", async () => {
    let copyId: string | null = COPY_ID;

    serveTRPC(async () => view("recipe", copyId));
    const result = render(view("recipe", COPY_ID));
    const go = vi.fn();

    act(() => result.current.press(go));
    await waitFor(() => expect(go).toHaveBeenCalledWith({ kind: "recipe", id: COPY_ID }));
    await waitFor(() => expect(result.current.isPending).toBe(false));

    copyId = null;
    act(() => result.current.press(go));
    await waitFor(() => expect(result.current.saved).toBeNull());
    expect(go).toHaveBeenCalledOnce();
  });

  it("navigates once when Open copy is pressed twice", async () => {
    let answer: (value: unknown) => void = () => {};

    serveTRPC(() => new Promise((resolve) => (answer = resolve)));
    const result = render(view("recipe", COPY_ID));
    const go = vi.fn();

    act(() => result.current.press(go));
    expect(result.current.isPending).toBe(true);
    act(() => result.current.press(go));
    await act(async () => answer(view("recipe", COPY_ID)));

    await waitFor(() => expect(result.current.isPending).toBe(false));
    expect(go).toHaveBeenCalledOnce();
  });

  it("reads Save, then Open copy, and Open recipe or cookbook for an original the reader may use", () => {
    expect(render(view("recipe", null)).current.label).toBe("save");
    expect(render(view("recipe", COPY_ID)).current.label).toBe("open");
    expect(render(view("cookbook", null)).current.label).toBe("saveCookbook");

    for (const kind of ["recipe", "cookbook"] as const) {
      const original = { kind, copy: { saved: { kind, id: COPY_ID, original: true } } };

      expect(render(original).current.label).toBe(
        kind === "recipe" ? "openRecipe" : "openCookbook"
      );
    }
  });

  it("opens the original it was handed rather than saving one", async () => {
    const original = { kind: "recipe", id: COPY_ID, original: true };

    serveTRPC(async () => ({ kind: "recipe", copy: { saved: original } }));
    const result = render({ kind: "recipe", copy: { saved: original } });
    const go = vi.fn();

    act(() => result.current.press(go));
    await waitFor(() => expect(go).toHaveBeenCalledWith(original));
    expect(queryClient.isMutating()).toBe(0);
  });

  it("says only that the recipe was not added to the plan when Add to plan fails", async () => {
    const result = render(view("plannedRecipe", null));

    expect(result.current.kind).toBe("plannedRecipe");
    act(() => result.current.press(vi.fn()));
    await failCall("shareLinks.save");

    await waitFor(() =>
      expect(adapter.toast.show).toHaveBeenCalledWith({
        severity: "danger",
        title: "recipes.savedCopy.notPlanned",
      })
    );
  });

  it("opens the plan on the day the household's entry sits on now", async () => {
    serveTRPC(async () => view("plannedRecipe", COPY_ID, "2026-12-01"));
    const result = render(view("plannedRecipe", COPY_ID, "2026-11-30"));
    const go = vi.fn();

    act(() => result.current.press(go));
    await waitFor(() =>
      expect(go).toHaveBeenCalledWith({ kind: "plannedRecipe", id: COPY_ID, date: "2026-12-01" })
    );
  });
});

describe("useSharedCopy from a Household Share", () => {
  const RECIPE = "123e4567-e89b-12d3-a456-426614174021";
  let queryClient: ReturnType<typeof createTestQueryClient>;
  let adapter: ReturnType<typeof fakePlatformAdapter>;

  const render = (shared: boolean) =>
    renderHook(() => useSharedCopy(shared ? { kind: "recipe", id: RECIPE } : null), {
      wrapper: createTestWrapper(queryClient, adapter),
    }).result;

  beforeEach(() => {
    resetTRPCFake();
    queryClient = createTestQueryClient();
    adapter = fakePlatformAdapter();
  });

  it("offers nothing on a recipe the household may use, and never asks", () => {
    const result = render(false);

    expect(result.current.available).toBe(false);
    expect(queryClient.getQueryCache().findAll()[0]?.state.fetchStatus).toBe("idle");
  });

  it("offers Save, then Open copy once the save answers the copy", async () => {
    serveTRPC(async (path) =>
      path === "householdShares.save" ? { kind: "recipe", id: COPY_ID } : { saved: null }
    );
    const result = render(true);

    await waitFor(() => expect(result.current.available).toBe(true));
    expect(result.current.saved).toBeNull();

    act(() => result.current.press(vi.fn()));

    await waitFor(() => expect(result.current.saved).toEqual({ kind: "recipe", id: COPY_ID }));
  });

  it("offers Open copy on the recipe once Add to plan saved its copy", async () => {
    const ENTRY = "123e4567-e89b-12d3-a456-426614174022";
    let recipeCopy: { kind: "recipe"; id: string } | null = null;

    serveTRPC(async (path, input) => {
      if (path === "householdShares.save") {
        recipeCopy = { kind: "recipe", id: COPY_ID };

        return { kind: "plannedRecipe", id: "own-entry", date: "2026-12-01" };
      }

      return (input as { kind: string }).kind === "recipe"
        ? { saved: recipeCopy }
        : { saved: null };
    });
    const { result } = renderHook(
      () => ({
        save: useSharedCopy({ kind: "recipe", id: RECIPE }),
        plan: useSharedCopy({ kind: "plannedRecipe", id: ENTRY }),
      }),
      { wrapper: createTestWrapper(queryClient, adapter) }
    );

    await waitFor(() => expect(result.current.plan.available).toBe(true));
    act(() => result.current.plan.press(vi.fn()));

    await waitFor(() => expect(result.current.save.saved).toEqual({ kind: "recipe", id: COPY_ID }));
  });

  it("is inert without a source", () => {
    const { result } = renderHook(() => useSharedCopy(null), {
      wrapper: createTestWrapper(queryClient, adapter),
    });

    expect(result.current.available).toBe(false);
    act(() => result.current.press(vi.fn()));
    expect(
      queryClient
        .getQueryCache()
        .findAll()
        .map((query) => query.state.fetchStatus)
    ).not.toContain("fetching");
    expect(queryClient.isMutating()).toBe(0);
  });

  it("says only that the recipe was not saved when a save fails", async () => {
    serveTRPC(async (path) => {
      if (path === "householdShares.save") throw new Error("offline");

      return { saved: null };
    });
    const result = render(true);

    await waitFor(() => expect(result.current.available).toBe(true));
    act(() => result.current.press(vi.fn()));

    await waitFor(() =>
      expect(adapter.toast.show).toHaveBeenCalledWith({
        severity: "danger",
        title: "recipes.savedCopy.notSaved",
      })
    );
  });
});
