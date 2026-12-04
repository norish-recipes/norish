/** A page whose row the Reader may no longer view shows gone, though the row is still cached. */
import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { createTestQueryClient, createTestWrapper } from "@norish/shared-react/platform/testing";

import { keyOf, resetTRPCFake } from "../../trpc/testing";
import { useCookbookQuery } from "../use-cookbook-query";
import { useRecipeQuery } from "../use-recipe-query";

vi.mock("../../trpc", async () => (await import("../../trpc/testing")).mockTRPC());

const smiths = { id: "smiths", name: "The Smiths", expiresAt: null };
const permissions = (sharers: { recipeSharers?: unknown[]; planSharers?: unknown[] }) => ({
  householdId: "ours",
  recipePolicy: { view: "household", edit: "household", delete: "household" },
  recipeSharers: [],
  planSharers: [],
  ...sharers,
});

describe("a page's row out of view", () => {
  beforeEach(() => resetTRPCFake());

  const setup = (held: object) => {
    const queryClient = createTestQueryClient();

    queryClient.setQueryData(keyOf("permissions.get"), held);
    queryClient.setQueryData(keyOf("recipes.get", { id: "stew" }), {
      id: "stew",
      householdId: "smiths",
    });
    queryClient.setQueryData(keyOf("cookbooks.get", { id: "soups" }), {
      id: "soups",
      householdId: "smiths",
    });
    const { result } = renderHook(
      () => ({ recipe: useRecipeQuery("stew"), cookbook: useCookbookQuery("soups") }),
      { wrapper: createTestWrapper(queryClient) }
    );

    return { queryClient, result };
  };

  it("shows a shared recipe and cookbook as gone once their share ends, though still held", async () => {
    const { queryClient, result } = setup(permissions({ recipeSharers: [smiths] }));

    expect(result.current.recipe.state).toBe("ready");
    expect(result.current.cookbook.cookbook).toBeDefined();

    act(() => queryClient.setQueryData(keyOf("permissions.get"), permissions({})));

    await waitFor(() => expect(result.current.recipe.state).toBe("not-found"));
    expect(result.current.recipe.recipe).toBeNull();
    expect(result.current.cookbook.isNotFound).toBe(true);
    expect(result.current.cookbook.cookbook).toBeUndefined();
  });

  it("shows a shared plan's recipe as gone once that plan's share ends", async () => {
    const { queryClient, result } = setup(permissions({ planSharers: [smiths] }));

    expect(result.current.recipe.state).toBe("ready");

    act(() => queryClient.setQueryData(keyOf("permissions.get"), permissions({})));

    await waitFor(() => expect(result.current.recipe.state).toBe("not-found"));
  });
});
