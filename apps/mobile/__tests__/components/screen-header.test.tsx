// @vitest-environment jsdom
import type { HeaderItem } from "@/lib/header-item";
import React from "react";
import { render } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

type Options = {
  title?: string;
  unstable_headerLeftItems?: () => unknown[];
  unstable_headerRightItems?: () => unknown[];
};

const held = vi.hoisted(() => ({ options: {} as Options, timersOpened: null as unknown }));

vi.mock("@/components/side-bar-items", () => ({
  PageActionBarItem: ({ action }: { action: { labelId: string } }) => <p>{action.labelId}</p>,
  useTimerBarItems: (onPress?: () => void) => {
    held.timersOpened = onPress;

    return ["timer"];
  },
}));
vi.mock("expo-router", () => ({
  Stack: {
    Screen: ({ options }: { options: Options }) => {
      held.options = options;

      return null;
    },
  },
}));

const { recipeAction } = await import("@/lib/page-action");
const { ScreenHeader } = await import("@/components/screen-header");

const item = (label: string): HeaderItem => ({ type: "button", label, onPress: () => {} });
const back = item("back");
const more = item("more");
const save = item("save");
const { OnSheet } = await import("@/components/on-sheet");

describe("ScreenHeader", () => {
  it("puts the timer badge after a screen's right items, and keeps its other options", () => {
    render(<ScreenHeader left={[back]} options={{ title: "T" }} right={[more]} />);

    expect(held.options.title).toBe("T");
    expect(held.options.unstable_headerLeftItems?.()).toEqual([back]);
    expect(held.options.unstable_headerRightItems?.()).toEqual([more, "timer"]);
  });

  it("gives a screen with no items of its own the timer badge", () => {
    render(<ScreenHeader right={[]} />);

    expect(held.options.unstable_headerRightItems?.()).toEqual(["timer"]);
  });

  it("leaves the right side to a nested header when `right` is left out", () => {
    render(<ScreenHeader left={[]} />);

    expect(held.options).not.toHaveProperty("unstable_headerRightItems");
  });

  it("shows no badge on a sheet", () => {
    render(
      <OnSheet value>
        <ScreenHeader right={[save]} />
      </OnSheet>
    );

    expect(held.options.unstable_headerRightItems?.()).toEqual([save]);
  });

  it("draws the action a page declares, and hands the badge its own press", () => {
    const onTimers = vi.fn();
    const { queryByText, rerender } = render(<ScreenHeader right={[]} onTimers={onTimers} />);

    expect(queryByText("recipes.detail.cook")).toBeNull();
    expect(held.timersOpened).toBe(onTimers);

    rerender(<ScreenHeader action={recipeAction({ id: "r1" })} right={[]} />);
    expect(queryByText("recipes.detail.cook")).not.toBeNull();
  });
});
