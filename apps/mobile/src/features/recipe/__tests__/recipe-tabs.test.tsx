// @vitest-environment jsdom
import type { ReactNode } from "react";
import React, { useImperativeHandle, useState } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { TabPage } from "../components/recipe-tabs";

const held = vi.hoisted(() => ({
  hidden: [] as string[],
  content: {} as Partial<Record<string, boolean>>,
  fullPageBack: vi.fn(),
}));

type Props = {
  children?: ReactNode;
  testID?: string;
  className?: string;
  accessibilityElementsHidden?: boolean;
  ref?: React.Ref<unknown>;
};

vi.mock("react-native", () => ({
  I18nManager: { isRTL: false },
  View: ({ children, testID, className, accessibilityElementsHidden, ref }: Props) => {
    useImperativeHandle(ref, () => testID ?? "switch", [testID]);

    return (
      <div
        aria-hidden={accessibilityElementsHidden}
        data-testid={testID}
        hidden={className === "hidden"}
      >
        {children}
      </div>
    );
  },
}));
vi.mock("react-native-reanimated", () => import("../../../../__tests__/mocks/reanimated"));
vi.mock("react-native-gesture-handler", () => import("../../../../__tests__/mocks/tab-pan"));
vi.mock("react-native-worklets", () => import("../../../../__tests__/mocks/tab-pan"));
vi.mock("react-native-safe-area-context", () => ({}));
vi.mock("@/lib/window-layout", async () =>
  (await import("../../../../__tests__/mocks/window-layout")).windowAt(() => [402, 874, 0])
);
vi.mock("@/lib/motion/settle-to", () => ({
  settleTo: (to: number, _config: object, done: (finished: boolean) => void) => {
    done(true);

    return to;
  },
}));
vi.mock("../hooks/use-full-page-back", () => ({ useFullPageBack: held.fullPageBack }));
vi.mock("@/lib/i18n/use-text", () => ({ useText: () => (id: string) => id }));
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
        aria-pressed={segment.value === value}
        data-testid={segment.testID}
        type="button"
        onClick={() => onChange(segment.value)}
      />
    )),
}));
vi.mock("@norish/shared-react/reader", () => ({
  useDevicePreference: () => [held.hidden, () => {}],
}));
vi.mock("@norish/shared-react/recipes", async (importOriginal) => {
  const real = await importOriginal<typeof import("@norish/shared-react/recipes")>();

  return { ...real, usePageSectionContent: () => held.content };
});
vi.mock("../components/recipe-sections", () => ({
  RecipeSection: ({ section: { name } }: { section: { name: string } }) => {
    const [ticked, setTicked] = useState(false);

    return (
      <button
        aria-pressed={ticked}
        data-testid="section"
        type="button"
        onClick={() => setTicked(true)}
      >
        {name}
      </button>
    );
  },
}));

const { dragFrom } = await import("../../../../__tests__/mocks/tab-pan");
const { RecipeTabs } = await import("../components/recipe-tabs");

const ALL = {
  ingredients: true,
  steps: true,
  notes: true,
  nutrition: true,
  categories: true,
  tags: true,
  country: true,
  source: true,
  cookbooks: true,
  rating: true,
};
const page = {
  scrollRef: { current: null },
  scrolled: { get: () => 0 },
  columnTop: { get: () => 0 },
  header: 116,
  end: 100,
  color: "white",
} as unknown as TabPage;
const arrange = (tabs: ReactNode, ingredients: ReactNode) => (
  <>
    {tabs}
    {ingredients}
  </>
);
const draw = (shared = false) =>
  render(<RecipeTabs arrange={arrange} shared={shared} page={page} />);
const tabs = () =>
  screen.queryAllByTestId(/^recipe-tab-/).map((tab) => tab.dataset.testid!.slice(11));
const panel = (key: string) =>
  [...screen.getByTestId(`recipe-panel-${key}`).querySelectorAll("button")].map(
    (section) => section.textContent
  );
/** Each tab's first section, as its place in the page. */
const FIRST = { ingredients: "ingredients", steps: "steps", info: "notes" };
type Tab = keyof typeof FIRST;
/** Whether the tab's panel can be read and pressed, also by VoiceOver. */
const shown = (key: Tab) => screen.queryByRole("button", { name: FIRST[key] }) !== null;
const drag = (key: Tab, ...moves: number[]) =>
  dragFrom(screen.getByRole("button", { name: FIRST[key] }), ...moves);

describe("RecipeTabs", () => {
  beforeEach(() => {
    held.hidden = [];
    held.content = ALL;
  });

  it("opens on Ingredients and shows the picked tab, keeping the others' state", () => {
    draw();
    expect(tabs()).toEqual(["ingredients", "steps", "info"]);
    expect([shown("ingredients"), shown("steps"), shown("info")]).toEqual([true, false, false]);

    fireEvent.click(screen.getByText("ingredients"));
    fireEvent.click(screen.getByTestId("recipe-tab-steps"));

    expect([shown("ingredients"), shown("steps")]).toEqual([false, true]);
    expect(screen.getByText("ingredients").getAttribute("aria-pressed")).toBe("true");
  });

  it("mounts a panel when its tab is first picked, and keeps it and its state after", () => {
    draw();
    expect([panel("steps"), panel("info")]).toEqual([[], []]);

    fireEvent.click(screen.getByTestId("recipe-tab-info"));
    expect(panel("info")).toEqual(["notes", "nutrition", "classification", "origin", "credits"]);
    expect(panel("steps")).toEqual([]);

    fireEvent.click(screen.getByText("notes"));
    fireEvent.click(screen.getByTestId("recipe-tab-ingredients"));
    fireEvent.click(screen.getByTestId("recipe-tab-info"));

    expect(screen.getByText("notes").getAttribute("aria-pressed")).toBe("true");
  });

  it("draws no tab with nothing to show, and opens on the first that is left", () => {
    held.content = { ...ALL, ingredients: false, steps: false };
    draw();

    expect(screen.queryByTestId("recipe-panel-ingredients")).toBeNull();
    expect(screen.queryByTestId("recipe-panel-steps")).toBeNull();
    expect(shown("info")).toBe(true);
  });

  it.each([
    ["steps", "ingredients"],
    ["ingredients", "steps"],
  ] as const)("keeps %s and its state when %s appears", (first, added) => {
    held.content = { [first]: true };
    const view = draw();

    fireEvent.click(screen.getByText(first));
    held.content = { [first]: true, [added]: true };
    view.rerender(<RecipeTabs arrange={arrange} shared={false} page={page} />);

    expect([shown(first), shown(added)]).toEqual([true, false]);
    expect(screen.getByText(first).getAttribute("aria-pressed")).toBe("true");
  });

  it("keeps the switch with the two tabs left, in order", () => {
    held.content = { ...ALL, steps: false };
    draw();

    expect(tabs()).toEqual(["ingredients", "info"]);
  });

  it("gives a recipe with only categories and tags an Info tab", () => {
    held.content = { ingredients: true, categories: true, tags: true };
    draw();
    fireEvent.click(screen.getByTestId("recipe-tab-info"));

    expect(panel("info")).toEqual(["classification"]);
  });

  it("draws no switch with one tab left, only its card", () => {
    held.content = { ingredients: true };
    draw();

    expect(tabs()).toEqual([]);
    expect(panel("ingredients")).toEqual(["ingredients"]);
    expect(shown("ingredients")).toBe(true);
  });

  it("leaves out Hidden Items, and cookbooks and the rating on a Share Link", () => {
    held.hidden = ["nutrition", "notes"];
    draw(true);
    fireEvent.click(screen.getByTestId("recipe-tab-info"));

    expect(panel("info")).toEqual(["classification", "credits"]);
  });

  it("drops Ingredients from the switch when drawn apart, showing it beside Steps", () => {
    render(<RecipeTabs apart arrange={arrange} shared={false} page={page} />);

    expect(tabs()).toEqual(["steps", "info"]);
    expect([shown("ingredients"), shown("steps")]).toEqual([true, true]);
  });

  it("keeps every panel's state and the picked tab when Ingredients goes apart and back", () => {
    const view = draw();

    fireEvent.click(screen.getByText("ingredients"));
    fireEvent.click(screen.getByTestId("recipe-tab-steps"));
    fireEvent.click(screen.getByText("steps"));
    fireEvent.click(screen.getByTestId("recipe-tab-info"));
    view.rerender(<RecipeTabs apart arrange={arrange} shared={false} page={page} />);
    view.rerender(<RecipeTabs arrange={arrange} shared={false} page={page} />);

    expect(shown("info")).toBe(true);
    for (const name of ["ingredients", "steps"]) {
      expect(screen.getByText(name).getAttribute("aria-pressed")).toBe("true");
    }
  });

  it("hands over no tab column when Ingredients is the only tab", () => {
    held.content = { ingredients: true };
    const seen: ReactNode[] = [];
    render(
      <RecipeTabs
        arrange={(tabs, ingredients) => {
          seen.push(tabs);

          return ingredients;
        }}
        shared={false}
        page={page}
      />
    );

    expect(seen.at(-1)).toBeNull();
  });

  it("keeps the closed pick when Ingredients goes apart and back unpicked", () => {
    const view = draw();

    fireEvent.click(screen.getByTestId("recipe-tab-ingredients"));
    view.rerender(<RecipeTabs apart arrange={arrange} shared={false} page={page} />);
    view.rerender(<RecipeTabs arrange={arrange} shared={false} page={page} />);

    expect([shown("ingredients"), shown("steps")]).toEqual([true, false]);
  });

  it("swipes to the next tab, which is drawn beside the first but not read out until it is there", () => {
    draw();
    const finger = drag("ingredients", -20, -200);

    expect([shown("ingredients"), shown("steps"), shown("info")]).toEqual([true, false, false]);
    expect(screen.getByText("steps").closest("[hidden]")).toBeNull();

    finger.release();

    expect([shown("ingredients"), shown("steps")]).toEqual([false, true]);
  });

  it("swipes Steps and Info beside Ingredients drawn apart, which a drag on them leaves as it is", () => {
    render(<RecipeTabs apart arrange={arrange} page={page} shared={false} />);

    drag("ingredients", -20, -300).release();
    expect([shown("ingredients"), shown("steps"), shown("info")]).toEqual([true, true, false]);

    drag("steps", -20, -300).release();
    expect([shown("ingredients"), shown("steps"), shown("info")]).toEqual([true, false, true]);
  });

  it("leaves a swipe back to iOS on the first tab only", () => {
    draw();
    expect(held.fullPageBack).toHaveBeenLastCalledWith(true);

    fireEvent.click(screen.getByTestId("recipe-tab-steps"));
    expect(held.fullPageBack).toHaveBeenLastCalledWith(false);
  });
});
