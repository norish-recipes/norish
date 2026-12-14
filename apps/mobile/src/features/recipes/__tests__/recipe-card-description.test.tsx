// @vitest-environment jsdom
import type { CardActions } from "@/hooks/use-card-actions";
import type { ReactNode } from "react";
import React from "react";
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import type { Rights } from "@norish/shared-react/reader";
import type { RecipeDashboardDTO } from "@norish/shared/contracts";

type Kids = { children?: ReactNode };

vi.mock("react-native", () => ({
  useWindowDimensions: () => ({ fontScale: 1 }),
  View: ({ children, accessibilityLabel }: Kids & { accessibilityLabel?: string }) => (
    <div aria-label={accessibilityLabel}>{children}</div>
  ),
  Text: ({ children }: Kids) => <span>{children}</span>,
}));
vi.mock("react-native-gesture-handler", () => ({
  GestureDetector: ({ children }: Kids) => children,
  useTapGesture: () => ({}),
}));
vi.mock("react-intl", () => ({
  useIntl: () => ({
    formatMessage: ({ id }: { id: string }, values?: { expiry: string; food: string }) =>
      values ? `${values.expiry}: ${values.food}` : id,
  }),
}));
vi.mock("@/components/card-photo", () => ({ CardPhoto: () => null }));
vi.mock("@/components/household-mark", () => ({
  SharedFromMark: ({ household }: { household: { name: string } }) => `shared by ${household.name}`,
}));
vi.mock("@/components/highlighted-text", () => ({ HighlightedText: () => null }));
vi.mock("@/components/pill", () => ({ Pill: () => null }));
vi.mock("@/components/press-tap", () => ({ PressTap: ({ children }: Kids) => children }));
vi.mock("@/components/icon", () => ({ Ionicons: () => null }));
vi.mock("@/hooks/use-pantry-stock-text", async () => {
  const { createPantryStockText } = await import("@norish/shared/lib/pantry-stock-text");

  return {
    EXPIRY_TONE_CLASS: {},
    usePantryStockText: () =>
      createPantryStockText({
        locale: "en",
        today: "2026-12-13",
        say: (message) => message,
        formatAmountUnit: () => "",
      }),
  };
});
vi.mock("@/lib/haptics", () => ({ lightImpact: () => {} }));
vi.mock("expo-router", () => ({ useRouter: () => ({ push: () => {} }) }));
vi.mock("@/lib/tab-routes", () => ({ recipeRoute: () => "/" }));
vi.mock("@norish/shared-react/platform", () => ({
  usePlatform: () => ({ navigation: { toRecipe: () => {} } }),
}));
vi.mock("@norish/shared-react/recipes", () => ({
  recipeCardFacts: (recipe: { description: string }) => ({
    description: recipe.description,
    tagNames: [],
    allergySet: new Set(),
    timeLabel: "",
    servings: "",
  }),
}));
vi.mock("@/features/recipes/hooks/use-card-action-menu", () => ({
  useCardActionMenu: () => ({ items: [], accessibilityProps: {} }),
}));
vi.mock("@/features/recipes/utils/card-actions", () => ({
  RECIPE_ACTION_DEFINITIONS: {},
  recipeMenuActions: () => [],
  recipeSwipeActions: () => [],
}));
vi.mock("@/features/recipes/components/card-menu", () => ({
  CardMenu: ({ children }: Kids) => children,
}));
vi.mock("@/features/recipes/components/favourite-mark", () => ({ FavouriteMark: () => null }));
vi.mock("@/features/recipes/components/match-text", () => ({ MatchText: () => null }));
vi.mock("@/features/recipes/components/swipe-actions", () => ({
  SwipeActions: ({ children }: Kids) => children,
}));
vi.mock("@/features/recipes/components/tag-chips", () => ({ TAG_GAP: 4, TagChips: () => null }));

const { RecipeCard } = await import("@/features/recipes/components/recipe-card");

const rights: Rights = {
  canView: true,
  canUse: true,
  canEdit: false,
  canDelete: false,
  sharedFrom: null,
  listed: true,
  readOnly: false,
};
const actions: CardActions = {
  rights: () => rights,
  canRemoveFromCookbook: false,
  toggleFavourite: vi.fn(),
  addToGroceries: vi.fn(),
  plan: vi.fn(),
  addToCookbook: vi.fn(),
  removeFromCookbook: vi.fn(),
  deleteRecipe: vi.fn(),
  addRecipes: vi.fn(),
  renameCookbook: vi.fn(),
  deleteCookbook: vi.fn(),
};

const recipe = (over: Partial<RecipeDashboardDTO>): RecipeDashboardDTO => ({
  id: "r1",
  userId: "u",
  householdId: "h",
  name: "Pasta",
  description: null,
  url: null,
  notes: null,
  originCountry: null,
  image: null,
  servings: 2,
  prepMinutes: null,
  cookMinutes: null,
  totalMinutes: null,
  calories: null,
  createdAt: new Date("2026-01-01"),
  updatedAt: new Date("2026-01-01"),
  version: 1,
  tags: [],
  categories: [],
  ...over,
});

const show = (over: Partial<RecipeDashboardDTO>, variant: "list" | "grid", given = actions) =>
  render(
    <RecipeCard
      actions={given}
      allergies={[]}
      isFavorite={false}
      recipe={recipe(over)}
      variant={variant}
    />
  );

describe("RecipeCard description", () => {
  it.each(["list", "grid"] as const)("shows it as plain text on the %s card", (variant) => {
    show({ description: "**Quick** [weeknight](https://x.test) dinner" }, variant);

    expect(screen.getByText("Quick weeknight dinner")).toBeTruthy();
  });

  it.each(["list", "grid"] as const)(
    "marks a recipe another household shares with its name on the %s card",
    (variant) => {
      show({ description: "Soup" }, variant, {
        ...actions,
        rights: () => ({
          ...rights,
          canUse: false,
          sharedFrom: { id: "smiths", name: "The Smiths", expiresAt: null },
        }),
      });

      expect(screen.getByText("shared by The Smiths")).toBeTruthy();
    }
  );

  it.each(["list", "grid"] as const)(
    "says why it ranks up for expiring food on the %s card",
    (variant) => {
      show(
        {
          description: "Quick dinner",
          pantryExpiring: { name: "Chicken", localeNames: {}, expiryDate: "2026-12-14" },
        },
        variant
      );

      expect(screen.getByText("expiresTomorrow: Chicken")).toBeTruthy();
      expect(screen.getByLabelText("Pasta, expiresTomorrow: Chicken")).toBeTruthy();
      expect(screen.queryByText("Quick dinner")).toBeNull();
    }
  );
});
