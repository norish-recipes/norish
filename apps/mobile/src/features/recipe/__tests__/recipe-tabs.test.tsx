// @vitest-environment jsdom
import type { ReactNode } from "react";
import React, { useImperativeHandle, useState } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const held = vi.hoisted(() => ({
  hidden: [] as string[],
  content: {} as Partial<Record<string, boolean>>,
}));

type Props = {
  children?: ReactNode;
  testID?: string;
  className?: string;
  ref?: React.Ref<unknown>;
};

vi.mock("react-native", () => ({
  View: ({ children, testID, className, ref }: Props) => {
    useImperativeHandle(ref, () => testID ?? "switch", [testID]);

    return (
      <div className={className} data-testid={testID}>
        {children}
      </div>
    );
  },
}));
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
  const { usePickedTab, useRecipeTabs } =
    await importOriginal<typeof import("@norish/shared-react/recipes")>();

  return { usePickedTab, useRecipeTabs, usePageSectionContent: () => held.content };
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
const onSwitch = vi.fn();
const arrange = (tabs: ReactNode, ingredients: ReactNode) => (
  <>
    {tabs}
    {ingredients}
  </>
);
const draw = (shared = false) =>
  render(<RecipeTabs arrange={arrange} shared={shared} onSwitch={onSwitch} />);
const tabs = () =>
  screen.queryAllByTestId(/^recipe-tab-/).map((tab) => tab.dataset.testid!.slice(11));
const panel = (key: string) =>
  [...screen.getByTestId(`recipe-panel-${key}`).querySelectorAll("button")].map(
    (section) => section.textContent
  );
const shown = (key: string) => screen.getByTestId(`recipe-panel-${key}`).className !== "hidden";

describe("RecipeTabs", () => {
  beforeEach(() => {
    held.hidden = [];
    held.content = ALL;
    onSwitch.mockClear();
  });

  it("opens on Ingredients and shows the picked tab, keeping the others' state", () => {
    draw();
    expect(tabs()).toEqual(["ingredients", "steps", "info"]);
    expect([shown("ingredients"), shown("steps"), shown("info")]).toEqual([true, false, false]);

    fireEvent.click(screen.getByText("ingredients"));
    fireEvent.click(screen.getByTestId("recipe-tab-steps"));

    expect([shown("ingredients"), shown("steps")]).toEqual([false, true]);
    expect(screen.getByText("ingredients").getAttribute("aria-pressed")).toBe("true");
    expect(onSwitch).toHaveBeenCalledOnce();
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
  ])("keeps %s and its state when %s appears", (first, added) => {
    held.content = { [first]: true };
    const view = draw();

    fireEvent.click(screen.getByText(first));
    held.content = { [first]: true, [added]: true };
    view.rerender(<RecipeTabs arrange={arrange} shared={false} onSwitch={onSwitch} />);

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
    render(<RecipeTabs apart arrange={arrange} shared={false} onSwitch={onSwitch} />);

    expect(tabs()).toEqual(["steps", "info"]);
    expect([shown("ingredients"), shown("steps")]).toEqual([true, true]);
  });

  it("keeps every panel's state and the picked tab when Ingredients goes apart and back", () => {
    const view = draw();

    fireEvent.click(screen.getByText("ingredients"));
    fireEvent.click(screen.getByTestId("recipe-tab-steps"));
    fireEvent.click(screen.getByText("steps"));
    fireEvent.click(screen.getByTestId("recipe-tab-info"));
    view.rerender(<RecipeTabs apart arrange={arrange} shared={false} onSwitch={onSwitch} />);
    view.rerender(<RecipeTabs arrange={arrange} shared={false} onSwitch={onSwitch} />);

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
        onSwitch={onSwitch}
      />
    );

    expect(seen.at(-1)).toBeNull();
  });

  it("keeps the closed pick when Ingredients goes apart and back unpicked", () => {
    const view = draw();

    fireEvent.click(screen.getByTestId("recipe-tab-ingredients"));
    view.rerender(<RecipeTabs apart arrange={arrange} shared={false} onSwitch={onSwitch} />);
    view.rerender(<RecipeTabs arrange={arrange} shared={false} onSwitch={onSwitch} />);

    expect([shown("ingredients"), shown("steps")]).toEqual([true, false]);
  });
});
