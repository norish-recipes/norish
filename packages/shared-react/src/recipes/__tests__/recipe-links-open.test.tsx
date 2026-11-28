/** A recipe link in a recipe's text opens only where the Reader lists that recipe's household. */
import type { ReactNode } from "react";
import { renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { FullRecipeDTO } from "@norish/shared/contracts";
import { createTestQueryClient, createTestWrapper } from "@norish/shared-react/platform/testing";

import { NoRightsContext } from "../../reader/use-permissions";
import { keyOf, resetTRPCFake } from "../../trpc/testing";
import { LoadedPageRecipe } from "../recipe-page-store";
import { useRecipeLinksOpen } from "../use-recipe-page";

vi.mock("../../trpc", async () => (await import("../../trpc/testing")).mockTRPC());

const smiths = { id: "smiths", name: "The Smiths", expiresAt: null };

const render = (householdId: string | null, { link = false } = {}) => {
  const queryClient = createTestQueryClient();
  const Base = createTestWrapper(queryClient);

  queryClient.setQueryData(keyOf("permissions.get"), {
    householdId: "ours",
    recipeSharers: [smiths],
    planSharers: [{ ...smiths, id: "joneses" }],
  });
  const page = (children: ReactNode) =>
    householdId === null ? (
      children
    ) : (
      <LoadedPageRecipe recipe={{ id: "r", householdId } as FullRecipeDTO}>
        {children}
      </LoadedPageRecipe>
    );

  return renderHook(() => useRecipeLinksOpen(), {
    wrapper: ({ children }) => (
      <Base>
        <NoRightsContext value={link}>{page(children)}</NoRightsContext>
      </Base>
    ),
  }).result;
};

describe("useRecipeLinksOpen", () => {
  beforeEach(() => resetTRPCFake());

  it("opens links in an own recipe and one a recipe share shows", async () => {
    const own = render("ours");
    const shared = render("smiths");

    await waitFor(() => expect(own.current).toBe(true));
    expect(shared.current).toBe(true);
  });

  it("keeps links as text in a shared plan's recipe, a Share Link's, and outside a page", () => {
    expect(render("joneses").current).toBe(false);
    expect(render("ours", { link: true }).current).toBe(false);
    expect(render(null).current).toBe(false);
  });
});
