import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import "@testing-library/jest-dom";

import { RecipeTabs } from "@/features/recipes/components/read-only/recipe-tabs";
import { SharedLinkScreen } from "@/features/recipes/shared-link-screen";

import { recipeTabs } from "@norish/shared-react/recipes";

Element.prototype.getAnimations ??= () => [];

vi.mock("next-intl", () => ({ useTranslations: () => (key: string) => key }));
vi.mock("@norish/shared-react/recipes", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useSharedViewQuery: (_token: string, id: string) => ({
    view: { kind: "recipe", recipe: { id } },
  }),
}));
vi.mock("@/features/recipes/lib/share-page-store", () => ({
  SharePageProvider: ({ children }: { children: React.ReactNode }) => children,
  SharedRecipeLoaded: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock("@/features/recipes/components/share/shared-recipe-page-mobile", () => ({
  SharedRecipePageMobile: () => <RecipeTabs renderSection={() => null} tabs={recipeTabs([])} />,
}));
vi.mock("@/features/recipes/components/share/shared-recipe-page-desktop", () => ({
  SharedRecipePageDesktop: () => null,
}));
vi.mock("@/components/recipes/shared-copy-pill", () => ({ SharedCopyPill: () => null }));
vi.mock("@/components/shared/auth-language-selector", () => ({ AuthLanguageSelector: () => null }));
vi.mock("@/components/timer-dock", () => ({ TimerTicker: () => null }));
vi.mock("@/features/recipes/components/read-only/recipe-page-tint", () => ({
  default: ({ children }: { children: React.ReactNode }) => children,
}));

describe("a share link's page", () => {
  it("opens each recipe on its first tab", async () => {
    window.scrollTo = vi.fn();
    const { rerender } = render(<SharedLinkScreen recipeId="soup" token="t" />);

    await userEvent.click(screen.getByRole("tab", { name: "steps" }));
    rerender(<SharedLinkScreen recipeId="stew" token="t" />);

    expect(screen.getByRole("tab", { name: "ingredients" })).toHaveAttribute(
      "aria-selected",
      "true"
    );
  });

  it("opens another link's recipe on its first tab", async () => {
    window.scrollTo = vi.fn();
    const { rerender } = render(<SharedLinkScreen recipeId={null} token="soup" />);

    await userEvent.click(screen.getByRole("tab", { name: "steps" }));
    rerender(<SharedLinkScreen recipeId={null} token="stew" />);

    expect(screen.getByRole("tab", { name: "ingredients" })).toHaveAttribute(
      "aria-selected",
      "true"
    );
  });
});
