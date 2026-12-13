// @vitest-environment jsdom
import type { ReactNode } from "react";
import React, { useEffect } from "react";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { FullRecipeDTO } from "@norish/shared/contracts";
import { LoadedPageRecipe, RecipePageProvider } from "@norish/shared-react/recipes";

const held = vi.hoisted(() => ({
  unfolded: false,
  /** How tall a layout pass finds every view. */
  height: 0,
  layouts: new Set<() => void>(),
}));

type Props = {
  children?: ReactNode;
  testID?: string;
  className?: string;
  style?: React.CSSProperties;
  accessibilityLabel?: string;
  accessibilityState?: { checked?: boolean; selected?: boolean; expanded?: boolean };
  onPress?: () => void;
  onLayout?: (event: object) => void;
};

const LINES = ["onions", "stock"].map((ingredientName, order) => ({
  id: `line-${order}`,
  version: 1,
  order,
  systemUsed: "metric",
  ingredientName,
  ingredientId: null,
  amount: 2,
  amountMax: null,
  unit: null,
}));
const RECIPE = {
  id: "recipe-1",
  servings: 2,
  systemUsed: "metric",
  dishColor: null,
  images: [],
  videos: [],
  recipeIngredients: LINES,
  steps: ["Chop.", "Serve."].map((step, order) => ({
    step,
    systemUsed: "metric",
    order,
    images: [],
    stepIngredients: order === 0 ? [{ ingredientOrder: 0, share: 1 }] : [],
  })),
} as unknown as FullRecipeDTO;

vi.mock("react-native", () => {
  const Host = ({ children, testID, className, style, onPress, onLayout, ...props }: Props) => {
    useEffect(() => {
      const report = () =>
        onLayout?.({ nativeEvent: { layout: { x: 0, y: 0, width: 300, height: held.height } } });

      held.layouts.add(report);

      return () => void held.layouts.delete(report);
    });

    return (
      <div
        aria-checked={props.accessibilityState?.checked}
        aria-expanded={props.accessibilityState?.expanded}
        aria-label={props.accessibilityLabel}
        aria-selected={props.accessibilityState?.selected}
        className={className}
        data-testid={testID}
        style={style}
        onClick={(event) => {
          if (!onPress) return;
          event.stopPropagation();
          onPress();
        }}
      >
        {children}
      </div>
    );
  };

  return {
    I18nManager: { isRTL: false },
    Pressable: Host,
    ScrollView: Host,
    Text: Host,
    View: Host,
  };
});
vi.mock("react-native-safe-area-context", () => ({}));
vi.mock(
  "@/components/tab-list-marker",
  () => import("../../../../__tests__/mocks/tab-list-marker")
);
vi.mock("@/lib/window-layout", async () =>
  (await import("../../../../__tests__/mocks/window-layout")).windowAt(() =>
    held.unfolded ? [951, 669, 84] : [466, 678, 84]
  )
);
vi.mock("react-native-reanimated", () => import("../../../../__tests__/mocks/reanimated"));
vi.mock("react-native-gesture-handler", () => import("../../../../__tests__/mocks/tab-pan"));
vi.mock("react-native-worklets", () => import("../../../../__tests__/mocks/tab-pan"));
vi.mock("../hooks/use-full-page-back", () => ({ useFullPageBack: () => {} }));
vi.mock("../components/recipe-hero", () => ({
  HERO_OVERLAP: 48,
  heroPhoto: () => ({ full: 430, overlap: 48, least: 276 }),
  RecipeHero: ({ height }: { height: number }) => <div data-testid="hero" style={{ height }} />,
}));
vi.mock("../components/recipe-header", () => ({ RecipeHeader: () => null }));
vi.mock("../components/recipe-sections", async () => {
  const { IngredientsSection } = await import("../components/ingredients-section");
  const { StepsSection } = await import("../components/steps-section");

  return {
    RecipeSection: ({ section: { name } }: { section: { name: string } }) =>
      name === "ingredients" ? <IngredientsSection /> : name === "steps" ? <StepsSection /> : null,
  };
});
vi.mock("../components/ingredient-icon-prefetch", () => ({ PrefetchIngredientIcons: () => null }));
vi.mock("../components/recipe-not-found", () => ({ RecipeNotFound: () => null }));
vi.mock("../components/inline-markdown", () => ({
  InlineMarkdown: ({ text }: { text: string }) => text,
}));
vi.mock("../components/timer-chip", () => ({}));
vi.mock("../hooks/use-page-routes", () => ({ usePageRoutes: () => ({}) }));
vi.mock("../hooks/use-recipe-menu", () => ({ useRecipeHeaderItems: () => [] }));
vi.mock("../hooks/use-step-timers", () => ({
  useStepTimers: (text: string) => ({ matches: [], marked: text }),
}));
vi.mock("@/components/animated-number", () => ({
  AnimatedNumber: ({ value }: { value: string }) => value,
}));
vi.mock("@/components/empty-card", () => ({ EmptyCard: () => null }));
vi.mock("@/components/icon", () => ({ Ionicons: () => null }));
vi.mock("@/components/icon-menu", () => ({ IconMenu: () => null }));
vi.mock("@/components/ingredient-icon", () => ({
  IngredientIcon: () => null,
  IngredientIconSlots: ({ children }: Props) => children,
  IngredientIconStack: () => null,
}));
vi.mock("@/components/screen-header", () => ({ ScreenHeader: () => null }));
vi.mock("@/components/segmented", () => ({
  Segmented: ({
    segments,
    value,
    onChange,
  }: {
    segments: { value: string; testID: string }[];
    value: string;
    onChange: (value: string) => void;
  }) =>
    segments.map((segment) => (
      <button
        key={segment.value}
        aria-selected={segment.value === value}
        data-testid={segment.testID}
        type="button"
        onClick={() => onChange(segment.value)}
      />
    )),
}));
vi.mock("@/components/server-image", () => ({ ServerImage: () => null }));
vi.mock("@/components/tick", () => ({ Tick: () => null }));
vi.mock("@/hooks/use-card-actions", () => ({ useCardActions: () => ({}) }));
vi.mock("@/hooks/use-resolved-color-scheme", () => ({ useResolvedColorScheme: () => "light" }));
vi.mock("@/hooks/use-token-color", () => ({ useTokenColor: () => "grey" }));
vi.mock("@/lib/back-header-item", () => ({ useBackHeaderItem: () => null }));
vi.mock("@/lib/haptics", () => ({ lightImpact: () => {} }));
vi.mock("@/lib/home-indicator", () => ({ useHomeIndicator: () => 0 }));
vi.mock("@/lib/i18n/use-text", () => ({ useText: () => (id: string) => id }));
vi.mock("@/lib/motion/fade-to", () => ({ useFadeTo: () => ({}) }));
vi.mock("@/lib/tab-bar-placement", () => ({ tabListBottomInset: () => 100 }));
vi.mock("expo-router", () => ({ useLocalSearchParams: () => ({}), useRouter: () => ({}) }));
vi.mock("expo-router/react-navigation", () => ({ useHeaderHeight: () => 0 }));
vi.mock("heroui-native", () => ({
  Skeleton: ({ style }: Props) => <div data-testid="bone" style={style} />,
  useThemeColor: (n: string[]) => n,
}));
vi.mock("react-intl", () => ({
  useIntl: () => ({ locale: "en", formatMessage: ({ id }: { id: string }) => id }),
}));
vi.mock("@norish/shared-react/config", async () => {
  const { spellingRules } = await import("@norish/shared/lib/spelling-keys");

  return { useLoadedSpellingRules: () => spellingRules(null) };
});
vi.mock("@norish/shared-react/reader", () => ({
  useDevicePreference: (name: string) => [name === "hiddenItems" ? [] : "theme"],
  useHiddenItemVisibility: () => ({ showFavorites: false }),
  useRights: () => ({ of: () => ({ canUse: false, readOnly: true }) }),
}));
vi.mock("@norish/shared-react/recipes", async (importOriginal) => {
  const real = await importOriginal<typeof import("@norish/shared-react/recipes")>();
  const usePageServings = () => real.useRecipePageStore((state) => state.servings) ?? 2;

  return {
    ...real,
    useAmountDisplayPreference: () => ({ mode: "decimal", toggleMode: () => {} }),
    useFavoritesMutation: () => ({}),
    useLoadedPageRecipe: () => RECIPE,
    usePageAbilities: () => ({ conversion: false, icons: null }),
    usePageIconOf: () => () => null,
    usePageIngredients: () =>
      real.scaleIngredients(RECIPE.recipeIngredients, RECIPE.servings, usePageServings()),
    usePageSectionContent: () => ({ ingredients: true, steps: true, notes: true }),
    usePageServings,
    useSystemConversion: () => ({ isAvailable: false }),
    useUnitFormatter: () => ({ formatUnitOnly: String }),
  };
});

const { dragFrom } = await import("../../../../__tests__/mocks/tab-pan");
const { RecipePage, RecipeSkeleton } = await import("../screens/recipe-screen");

const page = () => (
  <RecipePageProvider recipeId="recipe-1">
    <LoadedPageRecipe recipe={RECIPE}>
      <RecipePage />
    </LoadedPageRecipe>
  </RecipePageProvider>
);
const press = (testID: string) => fireEvent.click(screen.getByTestId(testID));
const state = (testID: string, name: string) =>
  screen.getByTestId(testID).getAttribute(`aria-${name}`);

/** Has every view laid out `height` tall. */
function layOut(height: number) {
  held.height = height;
  act(() => held.layouts.forEach((report) => report()));
}

/** What lies between a panel and the page's sides: an absolute box ignores its parent's padding. */
function sides(panel: Element) {
  const total = { left: 0, right: 0 };
  let absolute = false;

  for (let box: Element | null = panel; box instanceof HTMLElement; box = box.parentElement) {
    const { style } = box;

    for (const [side, padding] of [
      ["left", "paddingLeft"],
      ["right", "paddingRight"],
    ] as const) {
      if (!absolute && box !== panel) total[side] += parseFloat(style[padding]) || 0;
      total[side] += parseFloat(style[side]) || 0;
    }
    absolute = style.position === "absolute" || box.classList.contains("absolute");
  }

  return total;
}

describe("RecipePage on the Duo", () => {
  beforeEach(() => {
    held.unfolded = false;
    held.layouts.clear();
  });

  it("keeps the servings, a tick, a done step, its open line and the tab across a fold", () => {
    const shown = () => ({
      servings: screen.getByTestId("recipe-servings-value").textContent,
      onions: screen.getByTestId("recipe-ingredient-0").getAttribute("aria-label"),
      ticked: [state("recipe-ingredient-0", "checked"), state("recipe-ingredient-1", "checked")],
      done: [state("recipe-step-1-toggle", "selected"), state("recipe-step-2-toggle", "selected")],
      line: state("step-ingredients-toggle", "expanded"),
      info: state("recipe-tab-info", "selected"),
    });
    const changed = {
      servings: "3",
      onions: "3 onions",
      ticked: ["true", "false"],
      done: ["false", "true"],
      line: "true",
      info: "true",
    };
    const view = render(page());

    press("recipe-servings-increase");
    press("recipe-ingredient-0");
    press("recipe-tab-steps");
    press("recipe-step-2-toggle");
    press("step-ingredients-toggle");
    press("recipe-tab-info");
    expect(shown()).toEqual(changed);

    for (const unfolded of [true, false]) {
      held.unfolded = unfolded;
      view.rerender(page());
      expect(shown()).toEqual(changed);
    }
  });

  it.each([
    { unfolded: false, block: 200 },
    { unfolded: true, block: 200 },
  ])(
    "draws the skeleton's photo as tall as the page's, unfolded: $unfolded",
    ({ unfolded, block }) => {
      held.unfolded = unfolded;
      const skeleton = render(<RecipeSkeleton />);

      layOut(block);
      const bone = parseFloat(screen.getAllByTestId("bone")[0]!.style.height);

      skeleton.unmount();
      render(page());
      layOut(block);
      const photo = parseFloat(screen.getByTestId("hero").style.height);

      // Closed, the title block covers the photo's last 48 points, which the skeleton leaves out.
      expect(bone).toBe(unfolded ? photo : photo - 48);
      expect(photo).toBeLessThan(430);
    }
  );

  it("draws the unfolded page at its size at once: no measured height changes it", () => {
    held.unfolded = true;
    const { container } = render(page());

    layOut(0);
    const first = container.innerHTML;

    layOut(900);
    expect(container.innerHTML).toBe(first);
  });

  it("slides the closed page's Ingredients in as wide as they are at rest, clear of the side bar", () => {
    render(page());
    const panel = screen.getByTestId("recipe-panel-ingredients");
    const rest = sides(panel);

    expect(rest).toEqual({ left: 20, right: 104 });
    press("recipe-tab-steps");
    dragFrom(screen.getByTestId("recipe-step-1-toggle"), 20, 120);

    expect(sides(panel)).toEqual(rest);
  });
});
