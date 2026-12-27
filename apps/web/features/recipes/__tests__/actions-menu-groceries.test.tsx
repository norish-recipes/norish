import ActionsMenu from "@/features/recipes/components/page/actions-menu";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import "@testing-library/jest-dom";

import { onRecipePage } from "./recipe-page";

vi.mock("next-intl", () => ({ useTranslations: () => (key: string) => key }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => undefined }) }));
vi.mock("@norish/shared-react/trpc", async () =>
  (await import("@/__tests__/helpers/trpc-fake")).mockTRPC()
);
vi.mock("@norish/shared-react/reader", () => ({
  useRights: () => ({ of: () => ({ canUse: true, canEdit: false, canDelete: false }) }),
  usePermissions: () => false,
  useActiveAllergies: () => ({ allergies: [] }),
}));
vi.mock("@/hooks/use-recipes-mutations", () => ({
  useRecipesMutations: () => ({ deleteRecipes: () => undefined }),
}));
vi.mock("@/features/recipes/hooks/use-recipe-enrichment", () => ({
  useRecipeEnrichment: () => ({ states: {}, request: () => undefined }),
}));
vi.mock("@/features/recipes/components/page/page-wake-lock", () => ({
  usePageWakeLock: () => ({ isSupported: false }),
}));
vi.mock("@/components/Panel/consumers/mini-groceries", () => ({
  default: ({ open, initialServings, originalServings }: Record<string, unknown>) =>
    open ? <p>{`groceries at ${initialServings} of ${originalServings}`}</p> : null,
}));
vi.mock("@/components/Panel/consumers/mini-calendar", () => ({
  default: ({ open, servings }: Record<string, unknown>) =>
    open ? <p>{`planning for ${servings}`}</p> : null,
}));
vi.mock("@/components/Panel/consumers/mini-cookbooks", () => ({ default: () => null }));
vi.mock("@/components/share-link-panel", () => ({ default: () => null }));
vi.mock("@/components/shared/delete-recipe-modal", () => ({ DeleteRecipeModal: () => null }));

// jsdom has no scrollTo, which React Aria calls on the opened menu.
Element.prototype.scrollTo = () => undefined;

async function openAction(name: string) {
  fireEvent.click(screen.getByRole("button", { name: "actionsLabel" }));
  fireEvent.click(await screen.findByText(name));
}

describe("add to groceries and plan from the actions menu", () => {
  const renderMenu = () => {
    const { wrapper, page } = onRecipePage({ id: "r1", name: "Recipe", servings: 4 });

    render(<ActionsMenu id="r1" onPrint={() => undefined} />, { wrapper });

    return page;
  };

  it("starts at the recipe's servings", async () => {
    renderMenu();
    await openAction("groceries");

    expect(screen.getByText("groceries at 4 of 4")).toBeInTheDocument();
  });

  it("starts at the servings picked on the page", async () => {
    const page = renderMenu();

    act(() => page().setServings(2));
    await openAction("groceries");

    expect(screen.getByText("groceries at 2 of 4")).toBeInTheDocument();
  });

  it("plans for the servings picked on the page", async () => {
    const page = renderMenu();

    act(() => page().setServings(2));
    await openAction("plan");

    expect(screen.getByText("planning for 2")).toBeInTheDocument();
  });
});
