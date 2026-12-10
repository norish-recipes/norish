// @vitest-environment jsdom
import type { ReactElement, ReactNode } from "react";
import React from "react";
import { act, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { useDraftedPreference, useDraftStoreApi } from "@norish/shared-react/reader";
import { useRecipePageStore } from "@norish/shared-react/recipes";

type Route = { key: string; name: string; params: { id: string } };
type ScreenLayout = (props: { route: Route; children: ReactNode }) => ReactElement;

// Expo Router pushes a recipe linked from a recipe page into that page's own stack, and the
// layout's params follow the focused screen: here the linked recipe "b" over the page of "a".
const routes: Route[] = [
  { key: "a-page", name: "index", params: { id: "a" } },
  { key: "b-page", name: "index", params: { id: "b" } },
  { key: "b-servings", name: "servings", params: { id: "b" } },
  { key: "b-arrange", name: "arrange", params: { id: "b" } },
  { key: "b-cook", name: "cook", params: { id: "b" } },
];

vi.mock("@/lib/window-layout", () => ({ useSideBarScreens: () => ({}) }));
vi.mock("expo-router", () => {
  const Stack = ({ screenLayout }: { screenLayout: ScreenLayout }) =>
    routes.map((route) => (
      <React.Fragment key={route.key}>
        {screenLayout({
          route,
          children: (
            <>
              <Probe name={route.key} />
              <ColorProbe name={route.key} />
              {route.name === "arrange" ? <DraftOpener name={route.key} /> : null}
            </>
          ),
        })}
      </React.Fragment>
    ));

  Stack.Screen = () => null;

  return { Stack, useLocalSearchParams: () => ({ id: "b" }) };
});
vi.mock("@/components/sheet-options", () => ({
  EDITOR_OPTIONS: {},
  FIT_SHEET_OPTIONS: {},
  SHEET_OPTIONS: {},
  VIEWER_OPTIONS: {},
}));
vi.mock("@/lib/header-title", () => ({ HEADER_TITLE_STYLE: {} }));
vi.mock("@/lib/shown-recipe", () => ({ useMarkRecipeShown: vi.fn() }));
vi.mock("@norish/shared-react/config", () => ({ useIngredientsSubscription: vi.fn() }));
vi.mock("@norish/shared-react/recipes", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@norish/shared-react/recipes")>()),
  useRecipeEnrichmentSubscription: vi.fn(),
  useShareLinkSubscription: vi.fn(),
  useRecipeSubscription: vi.fn(),
}));
vi.mock("../components/screen-keep-awake", () => ({ ScreenKeepAwake: () => null }));

const openDraft: Record<string, () => void> = {};
const setServings: Record<string, (servings: number) => void> = {};

function Probe({ name }: { name: string }) {
  const recipeId = useRecipePageStore((state) => state.recipeId);
  const servings = useRecipePageStore((state) => state.servings);
  setServings[name] = useRecipePageStore((state) => state.setServings);

  return <span data-testid={name}>{`${recipeId} ${servings ?? "-"}`}</span>;
}

function ColorProbe({ name }: { name: string }) {
  const color = useDraftedPreference("recipePageColor");

  return <span data-testid={`${name}-color`}>{color ?? "stored"}</span>;
}

/** The sheet's own start of a draft over the stored choices. */
function DraftOpener({ name }: { name: string }) {
  const store = useDraftStoreApi();

  openDraft[name] = () => store.setState({ draft: { recipePageColor: "theme" } });

  return null;
}

const { RecipeLayout } = await import("../screens/recipe-layout");

describe("a recipe page with another recipe linked over it in its stack", () => {
  it("keeps the covered page on its own recipe", () => {
    render(<RecipeLayout />);

    expect(screen.getByTestId("a-page").textContent).toBe("a -");
    expect(screen.getByTestId("b-page").textContent).toBe("b -");
  });

  it("shares a recipe's store between its page and its sheets only", () => {
    render(<RecipeLayout />);

    act(() => setServings["b-servings"]?.(6));

    expect(screen.getByTestId("b-page").textContent).toBe("b 6");
    expect(screen.getByTestId("a-page").textContent).toBe("a -");
  });

  it("holds an Arrange draft on the page and its sheet only, never in cook mode", () => {
    render(<RecipeLayout />);

    act(() => openDraft["b-arrange"]?.());

    expect(screen.getByTestId("b-page-color").textContent).toBe("theme");
    expect(screen.getByTestId("b-arrange-color").textContent).toBe("theme");
    expect(screen.getByTestId("b-servings-color").textContent).toBe("stored");
    expect(screen.getByTestId("b-cook-color").textContent).toBe("stored");
  });
});
