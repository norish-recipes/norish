import { screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import "@testing-library/jest-dom";

import { renderWithDevicePreferences } from "@/__tests__/helpers/device-preferences";
import { SharedRecipePageDesktop } from "@/features/recipes/components/share/shared-recipe-page-desktop";

vi.mock("@norish/shared-react/trpc", () => import("@/__tests__/helpers/device-preferences-trpc"));
vi.mock("next-intl", () => ({
  useFormatter: () => ({ list: (items: string[]) => items.join(", ") }),
  useLocale: () => "en",
  useTranslations: () => (key: string) => key,
}));
vi.mock("@/features/recipes/components/media/media-carousel", () => ({
  default: () => null,
  buildMediaItems: () => [],
}));
vi.mock("@/components/shared/smart-markdown-renderer", () => ({
  default: ({ text }: { text: string }) => <p>{text}</p>,
}));
vi.mock("@/features/recipes/components/read-only/source-card", () => ({
  default: () => <div data-testid="added-by" />,
}));
vi.mock("@/features/recipes/lib/share-page-store", () => ({
  useSharedRecipe: () => ({
    name: "Soup",
    description: null,
    url: null,
    author: { id: "u1", name: "Maria", image: null },
    categories: [],
    tags: [],
    prepMinutes: null,
    cookMinutes: null,
    totalMinutes: null,
    recipeIngredients: [],
    steps: [],
    notes: null,
  }),
  useShareServings: () => 2,
}));

describe("a shared recipe's author on the desktop page", () => {
  it("shows once, in the Source section, not on the photo too", () => {
    const { container } = renderWithDevicePreferences(<SharedRecipePageDesktop actions={null} />, {
      kind: "desktop",
      forVisit: true,
      values: { hiddenItems: [] },
    });

    expect(screen.getAllByTestId("added-by")).toHaveLength(1);
    expect(container.querySelector(".top-4.left-4")).toBeNull();
  });
});
