// @vitest-environment jsdom
/** The page with no text on the Duo: Categories lead, and unfolded Recent and Quick filters split on the fold. */
import type { ReactNode } from "react";
import React from "react";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { useTabScroll } from "../../../../__tests__/mocks/use-tab-scroll";
import { Discover } from "../components/discover";

type Box = { children?: ReactNode; testID?: string; style?: { width?: number } };

const world = vi.hoisted(() => ({ window: [402, 874, 0] as [number, number, number] }));

vi.mock("react-native", () => ({
  View: ({ children, style }: Box) => <div data-width={style?.width}>{children}</div>,
  Text: ({ children }: Box) => <span>{children}</span>,
  Pressable: ({ children }: Box) => <button>{children}</button>,
}));
vi.mock("@/lib/window-layout", async () => {
  const { windowLayout } =
    await vi.importActual<typeof import("@/lib/window-layout")>("@/lib/window-layout");

  return { useWindowLayout: () => windowLayout(...world.window) };
});
vi.mock("react-native-safe-area-context", () => ({}));
vi.mock("../components/search-scroll", () => ({
  SearchScroll: ({ children, bottomInset }: Box & { bottomInset?: number }) => (
    <div data-inset={String(bottomInset)} data-testid="discover">
      {children}
    </div>
  ),
}));
vi.mock("@/components/section", () => ({
  Section: ({ title, children }: Box & { title: string }) => (
    <section data-testid={`section-${title}`}>{children}</section>
  ),
}));
vi.mock("@/components/card", () => ({ Card: () => null, CardRow: () => null }));
vi.mock("@/components/card-photo", () => ({ CardPhoto: () => null }));
vi.mock("@/components/icon", () => ({ Ionicons: () => null }));
vi.mock("@/components/pressable-scale", () => ({ PressableScale: () => null }));
vi.mock("@/components/toggle-chip", () => ({ ToggleChip: () => null }));
vi.mock("@/hooks/use-category-label", () => ({ useCategoryLabel: () => () => "" }));
vi.mock("@/hooks/use-token-color", () => ({ useTokenColor: () => "#000" }));
vi.mock("heroui-native", () => ({ Skeleton: () => null }));
vi.mock("react-intl", () => ({
  useIntl: () => ({ formatMessage: ({ id }: { id: string }) => id }),
}));
vi.mock("@norish/shared-react/offline/react", () => ({
  useConnectivity: () => ({ isOffline: false }),
}));
vi.mock("@norish/shared-react/reader", () => ({ useHiddenItemVisibility: () => ({}) }));
vi.mock("@norish/shared-react/recipes", () => ({
  useLibraryFilters: () => () => {},
  useLibraryDiscover: () => ({
    data: { categories: [{ name: "Dinner", image: null }], tags: ["quick"] },
    isError: false,
  }),
}));
vi.mock("../hooks/use-recent-searches", () => ({
  useRecentSearches: () => ({ recents: ["soup"], clear: () => {} }),
}));
vi.mock("../utils/search-chips", () => ({ quickFilters: () => [] }));

const RECENT = "section-recipes.search.recent";
const CATEGORIES = "section-common.filters.categories";
const QUICK = "section-recipes.search.quickFilters";

function sectionOrder() {
  return Array.from(document.querySelectorAll("section")).map((node) => node.dataset.testid);
}

function draw(bottomInset?: number) {
  render(
    <Discover
      bottomInset={bottomInset}
      focused={false}
      scroll={useTabScroll()}
      onEdit={() => {}}
      onPicked={() => {}}
      onRun={() => {}}
    />
  );
}

describe("Discover", () => {
  afterEach(() => {
    cleanup();
    world.window = [402, 874, 0];
  });

  it("puts Recent before Categories on a phone", () => {
    draw();

    expect(sectionOrder().slice(0, 2)).toEqual([RECENT, CATEGORIES]);
  });

  it("puts Categories before Recent on the Duo closed", () => {
    world.window = [466, 678, 84];
    draw();

    expect(sectionOrder().slice(0, 2)).toEqual([CATEGORIES, RECENT]);
  });

  it("unfolded, spans Categories and splits Recent and Quick filters on the fold", () => {
    world.window = [951, 669, 84];
    draw();

    expect(screen.getByTestId(CATEGORIES).closest("[data-width]")).toBeNull();
    expect(screen.getByTestId(RECENT).closest("[data-width]")?.getAttribute("data-width")).toBe(
      "435.5"
    );
    expect(screen.getByTestId(QUICK).closest("[data-width]")?.getAttribute("data-width")).toBe(
      "371.5"
    );
  });

  it("ends where it is told, above the chips", () => {
    draw(138);

    expect(screen.getByTestId("discover").dataset.inset).toBe("138");
  });
});
