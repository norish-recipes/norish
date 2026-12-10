// @vitest-environment jsdom
/** The typing state: the "Search for" row at once, skeletons while loading, a heading only for a kind with rows. */
import type { ReactNode } from "react";
import React from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { RecipeDashboardDTO } from "@norish/shared/contracts";

import type { NarrowRow } from "../utils/search-suggestions";
import { useTabScroll } from "../../../../__tests__/mocks/use-tab-scroll";
import { TypingSuggestions } from "../components/typing-suggestions";

type Box = { children?: ReactNode; testID?: string; style?: { width?: number } };
type RowProps = Box & { label?: ReactNode; after?: ReactNode; onPress?: () => void };
type Label = { accessibilityLabel?: string };

vi.mock("react-native", () => ({
  I18nManager: { isRTL: false },
  ScrollView: ({ children, testID }: Box) => <div data-testid={testID}>{children}</div>,
  // A column keeps its width, so a test can tell the fold's columns apart.
  View: ({ children, style }: Box) => <div data-width={style?.width}>{children}</div>,
  Text: ({ children }: Box) => <span>{children}</span>,
  Pressable: ({ children, testID, onPress, accessibilityLabel }: RowProps & Label) => (
    <button aria-label={accessibilityLabel} data-testid={testID} onClick={onPress}>
      {children}
    </button>
  ),
}));
// One column, as on every iPhone, unless a case unfolds the Duo.
vi.mock("@/lib/window-layout", async () => {
  const { windowLayout } =
    await vi.importActual<typeof import("@/lib/window-layout")>("@/lib/window-layout");

  return { useWindowLayout: () => windowLayout(...mocks.window) };
});
vi.mock("react-native-safe-area-context", () => ({}));
vi.mock("../components/search-scroll", () => ({
  SearchScroll: ({ children, testID, bottomInset }: Box & { bottomInset?: number }) => (
    <div data-inset={String(bottomInset)} data-testid={testID}>
      {children}
    </div>
  ),
}));
vi.mock("@/components/card", () => ({
  Card: ({ children, testID }: Box) => <div data-testid={testID}>{children}</div>,
  // `after` sits beside the row's button, as on the device.
  CardRow: ({ label, testID, onPress, children, after }: RowProps) => (
    <div>
      <button data-testid={testID} onClick={onPress}>
        {label}
        {children}
      </button>
      {after}
    </div>
  ),
}));
vi.mock("@/components/card-photo", () => ({ CardPhoto: () => null }));
vi.mock("@/components/highlighted-text", () => ({
  HighlightedText: ({ text }: { text: string }) => <span>{text}</span>,
}));
vi.mock("@/components/ingredient-icon", () => ({
  IngredientIcon: () => null,
  IngredientIconSlots: ({ children }: Box) => <>{children}</>,
}));
vi.mock("@/components/section-label", () => ({
  SectionLabel: ({ children }: Box) => <h2>{children}</h2>,
}));
vi.mock("@/hooks/use-token-color", () => ({ useTokenColor: () => "#000" }));
vi.mock("@expo/vector-icons/Ionicons", () => ({ default: () => null }));
vi.mock("heroui-native", () => ({ Skeleton: () => <i data-testid="skeleton" /> }));
vi.mock("react-intl", () => ({
  useIntl: () => ({
    formatMessage: ({ id }: { id: string }, values?: Record<string, string>) =>
      values ? `${id}(${Object.values(values).join()})` : id,
  }),
}));
vi.mock("@norish/shared-react/platform", () => ({
  usePlatform: () => ({ navigation: { toRecipe: mocks.open } }),
}));
vi.mock("@norish/shared-react/ingredients", () => ({
  useIngredientIcons: (ids: string[]) => mocks.icons(ids),
}));
vi.mock("@norish/shared-react/recipes", () => ({
  recipeCardFacts: () => ({ timeLabel: "30m", servings: 4 }),
}));

const mocks = vi.hoisted(() => ({
  open: vi.fn(),
  icons: vi.fn(),
  window: [402, 874, 0] as [number, number, number],
}));

const recipe = { id: "r1", name: "Hoisin Chicken", image: null } as RecipeDashboardDTO;
const base = {
  text: "chick",
  loading: false,
  recipes: [recipe],
  narrowRows: [
    { kind: "tag" as const, name: "chicken" },
    { kind: "category" as const, name: "Poultry", label: "Chicken dishes" },
  ],
  searchWords: "chick",
  scroll: useTabScroll(),
  onConfirm: vi.fn(),
  onFill: vi.fn(),
  onNarrow: vi.fn(),
};

describe("the typing state", () => {
  it("confirms from the Search for row, opens a recipe, narrows to a row", () => {
    const onConfirm = vi.fn();
    const onNarrow = vi.fn();

    render(<TypingSuggestions {...base} onConfirm={onConfirm} onNarrow={onNarrow} />);
    fireEvent.click(screen.getByTestId("search-for-row"));
    fireEvent.click(screen.getByTestId("search-suggestion-recipe-r1"));
    fireEvent.click(screen.getByTestId("search-narrow-tag-chicken"));

    expect(onConfirm).toHaveBeenCalledOnce();
    expect(mocks.open).toHaveBeenCalledWith("r1");
    expect(onNarrow).toHaveBeenCalledWith({ kind: "tag", name: "chicken" });
  });

  it("fills a row's whole text from its arrow, without opening, narrowing or confirming", () => {
    const onFill = vi.fn();
    const onNarrow = vi.fn();
    const onConfirm = vi.fn();
    mocks.open.mockClear();

    render(
      <TypingSuggestions {...base} onConfirm={onConfirm} onFill={onFill} onNarrow={onNarrow} />
    );
    fireEvent.click(screen.getByLabelText("common.completions.fill(Hoisin Chicken)"));
    fireEvent.click(screen.getByTestId("search-fill-tag-chicken"));
    fireEvent.click(screen.getByLabelText("common.completions.fill(Chicken dishes)"));

    expect(onFill.mock.calls).toEqual([["Hoisin Chicken"], ["chicken"], ["Chicken dishes"]]);
    expect(mocks.open).not.toHaveBeenCalled();
    expect(onNarrow).not.toHaveBeenCalled();
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it("puts no arrow on a row the field's text no longer matches, which still opens", () => {
    mocks.open.mockClear();

    render(<TypingSuggestions {...base} text="rice" />);

    expect(screen.queryByLabelText("common.completions.fill(Hoisin Chicken)")).toBeNull();
    expect(screen.queryByTestId("search-fill-tag-chicken")).toBeNull();
    fireEvent.click(screen.getByTestId("search-suggestion-recipe-r1"));
    expect(mocks.open).toHaveBeenCalledWith("r1");
  });

  it("keeps the arrow on a row asked for the field's text that does not match it by name", () => {
    const found = { id: "r2", name: "Hoisin Stir-fry", image: null } as RecipeDashboardDTO;

    render(<TypingSuggestions {...base} recipes={[found]} />);

    expect(screen.getByTestId("search-fill-recipe-r2")).toBeTruthy();
  });

  it("keeps the arrow on a row from older text that still matches the field's text", () => {
    render(<TypingSuggestions {...base} text="chicke" />);

    expect(screen.getByTestId("search-fill-recipe-r1")).toBeTruthy();
    expect(screen.getByTestId("search-fill-tag-chicken")).toBeTruthy();
  });

  it("shows a Category by its label and narrows by its stored name", () => {
    const onNarrow = vi.fn();

    render(<TypingSuggestions {...base} onNarrow={onNarrow} />);

    expect(screen.getByTestId("search-narrow-category-Poultry").textContent).toContain(
      "Chicken dishes"
    );

    fireEvent.click(screen.getByTestId("search-narrow-category-Poultry"));

    expect(onNarrow).toHaveBeenCalledWith({
      kind: "category",
      name: "Poultry",
      label: "Chicken dishes",
    });
  });

  it("shows the Search for row and skeletons while loading, never an empty area", () => {
    render(<TypingSuggestions {...base} loading recipes={[]} narrowRows={[]} />);

    expect(screen.getByTestId("search-for-row")).toBeTruthy();
    expect(screen.getAllByTestId("skeleton").length).toBeGreaterThan(0);
    expect(screen.getByText("recipes.search.recipes")).toBeTruthy();
    // One skeleton block per section, each with its own id.
    expect(screen.getByTestId("search-recipes-loading")).toBeTruthy();
    expect(screen.getByTestId("search-narrow-loading")).toBeTruthy();
  });

  it("leaves out the heading of a kind with no rows, and all of them with no matches", () => {
    const { rerender } = render(<TypingSuggestions {...base} recipes={[]} />);

    expect(screen.queryByText("recipes.search.recipes")).toBeNull();
    expect(screen.getByText("recipes.search.narrowTo")).toBeTruthy();

    rerender(<TypingSuggestions {...base} recipes={[]} narrowRows={[]} />);

    expect(screen.queryByText("recipes.search.narrowTo")).toBeNull();
    expect(screen.getByTestId("search-for-row")).toBeTruthy();
  });

  it("reads the icons of the suggested foods, as no other surface may have", () => {
    const narrowRows: NarrowRow[] = [
      { kind: "ingredient", id: "f1", name: "chicken", food: { name: "chicken", localeNames: {} } },
      { kind: "tag", name: "chicken" },
    ];

    render(<TypingSuggestions {...base} narrowRows={narrowRows} />);

    expect(mocks.icons).toHaveBeenLastCalledWith(["f1"]);
  });
});

describe("the typing state on the Duo", () => {
  afterEach(() => {
    cleanup();
    mocks.window = [402, 874, 0];
  });

  it("puts the recipes left of the fold and Narrow to right of it, unfolded", () => {
    mocks.window = [951, 669, 84];
    render(<TypingSuggestions {...base} />);

    const recipes = screen.getByTestId("search-suggestion-recipe-r1").closest("[data-width]");
    const narrow = screen.getByTestId("search-narrow-tag-chicken").closest("[data-width]");

    expect(recipes?.getAttribute("data-width")).toBe("435.5");
    expect(narrow?.getAttribute("data-width")).toBe("371.5");
  });

  it("stacks them in one column closed", () => {
    mocks.window = [466, 678, 84];
    render(<TypingSuggestions {...base} />);

    expect(screen.getByTestId("search-suggestion-recipe-r1").closest("[data-width]")).toBeNull();
    expect(screen.getByTestId("search-narrow-tag-chicken").closest("[data-width]")).toBeNull();
  });

  it("ends the rows where it is told, above the chips", () => {
    render(<TypingSuggestions {...base} bottomInset={426} />);

    expect(screen.getByTestId("search-typing").dataset.inset).toBe("426");
  });
});
