import { screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import "@testing-library/jest-dom";

import { renderWithDevicePreferences } from "@/__tests__/helpers/device-preferences";
import { SharedRecipePageDesktop } from "@/features/recipes/components/share/shared-recipe-page-desktop";
import { SharedRecipePageMobile } from "@/features/recipes/components/share/shared-recipe-page-mobile";

vi.mock("@norish/shared-react/trpc", () => import("@/__tests__/helpers/device-preferences-trpc"));
vi.mock("next-intl", () => ({
  useFormatter: () => ({ list: (items: string[]) => items.join(", ") }),
  useLocale: () => "en",
  useTranslations: () => (key: string) => key,
}));
vi.mock("@/components/shared/open-in-app", () => ({ OpenInApp: () => null }));
vi.mock("@/components/shared/auth-language-selector", () => ({ AuthLanguageSelector: () => null }));
vi.mock("@/features/recipes/components/read-only/readonly-recipe-sections", () => ({
  ReadonlyRecipeMedia: () => null,
}));
vi.mock("@/features/recipes/components/share/shared-recipe-section", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  SharedRecipeSection: ({ section }: { section: { name: string } }) => (
    <p data-testid="section">{section.name}</p>
  ),
}));
vi.mock("@/features/recipes/lib/share-page-store", () => ({
  useSharedRecipe: () => ({
    name: "Soup",
    description: null,
    categories: [],
    tags: [],
    totalMinutes: null,
    servings: 2,
    calories: 420,
    notes: "Stir.",
    url: "https://example.test/soup",
    fat: null,
    carbs: null,
    protein: null,
    recipeIngredients: [{}],
    steps: [{}],
  }),
  useShareServings: () => 2,
}));

const drawn = () => screen.getAllByTestId("section").map((node) => node.textContent);

function renderShared(kind: "phone" | "desktop", hiddenItems: string[]) {
  const page =
    kind === "phone" ? (
      <SharedRecipePageMobile actions={null} />
    ) : (
      <SharedRecipePageDesktop actions={null} />
    );

  renderWithDevicePreferences(page, { kind, forVisit: true, values: { hiddenItems } });
}

describe("a shared recipe page", () => {
  it("on a phone, leaves out the Nutrition the reader hid, calories included", () => {
    renderShared("phone", ["nutrition"]);

    expect(drawn()).toEqual(["ingredients", "steps", "notes", "credits"]);
    expect(screen.queryByText("calories")).not.toBeInTheDocument();
  });

  it("on a phone, draws Nutrition and calories for a reader who hid nothing", () => {
    renderShared("phone", []);

    expect(drawn()).toEqual(["ingredients", "steps", "notes", "nutrition", "credits"]);
    expect(screen.getByText("calories")).toBeInTheDocument();
  });

  it("on a desktop, leaves out the Nutrition the reader hid", () => {
    renderShared("desktop", ["nutrition"]);

    expect(drawn()).toEqual(["ingredients", "steps", "notes", "credits"]);
  });

  it("on a desktop, draws Nutrition for a reader who hid nothing", () => {
    renderShared("desktop", []);

    expect(drawn()).toEqual(["ingredients", "steps", "notes", "nutrition", "credits"]);
  });
});
