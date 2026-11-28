/** An own entry's Share and Duplicate need use of its recipe, which a share only shows. */
import { renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { createTestQueryClient, createTestWrapper } from "@norish/shared-react/platform/testing";

import { useMayUseRecipe } from "../../recipes/use-recipe-query";
import { keyOf, resetTRPCFake } from "../../trpc/testing";

vi.mock("../../trpc", async () => (await import("../../trpc/testing")).mockTRPC());

const render = (recipeHousehold: string | null) => {
  const queryClient = createTestQueryClient();

  queryClient.setQueryData(keyOf("permissions.get"), {
    householdId: "ours",
    recipeSharers: [{ id: "smiths", name: "The Smiths", expiresAt: null }],
  });
  if (recipeHousehold) {
    queryClient.setQueryData(keyOf("recipes.get", { id: "stew" }), {
      id: "stew",
      householdId: recipeHousehold,
    });
  }

  return renderHook(() => useMayUseRecipe("stew"), {
    wrapper: createTestWrapper(queryClient),
  }).result;
};

describe("useMayUseRecipe", () => {
  beforeEach(() => resetTRPCFake());

  it("lets the Reader use their own household's recipe", async () => {
    const result = render("ours");

    await waitFor(() => expect(result.current).toBe(true));
  });

  it("refuses a recipe only seen through a share, and one not read yet", () => {
    expect(render("smiths").current).toBe(false);
    expect(render(null).current).toBe(false);
  });
});
