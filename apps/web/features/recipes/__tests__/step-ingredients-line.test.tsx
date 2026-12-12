import { act, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import "@testing-library/jest-dom";

import { StepIngredientsLine } from "@/features/recipes/components/read-only/step-ingredients-line";

vi.mock("@norish/shared-react/reader", async () =>
  (await import("@/__tests__/helpers/reader-mock")).mockDevicePreferences()
);
vi.mock("@norish/shared-react/recipes", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@norish/shared-react/recipes")>()),
  useAmountDisplayPreference: () => ({ mode: "decimal" }),
}));
vi.mock("@norish/shared-react/ingredients", () => ({
  useListHasIcon: () => true,
  useIngredientIconAddress: () => "/icon.png",
}));
vi.mock("@/hooks/use-unit-formatter", () => ({
  useUnitFormatter: () => ({ formatUnitOnly: (unit: string) => unit }),
}));
vi.mock("next-intl", () => ({ useTranslations: () => (key: string) => key }));

const LINES = (
  [
    ["water", 200, "ml"],
    ["salt", 5, "g"],
    ["flour", 300, "g"],
  ] as const
).map(([ingredientName, amount, unit], order) => ({
  ingredientName,
  amount,
  unit,
  systemUsed: "metric",
  order,
  icon: "/icon.png",
}));
const REFS = LINES.map(({ order }) => ({ ingredientOrder: order, share: 1, order }));
const line = <StepIngredientsLine ingredients={LINES} refs={REFS} systemUsed="metric" />;

/** Every observer made, with what it watches and a way to report a resize. */
const observers: { watched: Element[]; resize: () => void }[] = [];
let available = 1000;

beforeEach(() => {
  observers.length = 0;
  available = 1000;
  vi.stubGlobal(
    "ResizeObserver",
    class {
      watched: Element[] = [];
      constructor(public resize: () => void) {
        observers.push(this);
      }
      observe = (node: Element) => void this.watched.push(node);
      disconnect() {}
    }
  );
  // jsdom lays nothing out: each name and icon is 50px wide, the rest nothing.
  vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockImplementation(function (
    this: HTMLElement
  ) {
    return ["name", "icon"].includes(this.dataset.fit ?? "") ? 50 : 0;
  });
  vi.spyOn(Element.prototype, "clientWidth", "get").mockImplementation(() => available);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("a step's closed line", () => {
  it("keeps one observer across renders", () => {
    const { rerender } = render(line);

    rerender(<StepIngredientsLine ingredients={LINES} refs={[...REFS]} systemUsed="metric" />);

    expect(observers).toHaveLength(1);
  });

  it("measures again when the icon stack changes size, and hides the names left out", () => {
    const { container } = render(line);
    const stack = container.querySelector("[data-fit='icon']")!.closest("[data-fit-stack]");

    expect(observers.at(-1)!.watched).toContain(stack);
    expect(screen.getByText("flour").parentElement).not.toHaveAttribute("aria-hidden");

    available = 180;
    act(() => observers.at(-1)!.resize());

    expect(screen.getByText("flour").parentElement).toHaveAttribute("aria-hidden", "true");
    expect(screen.getByText("water").parentElement).not.toHaveAttribute("aria-hidden");
  });
});

describe("opening a step's line", () => {
  it("keeps the names as they are and folds the lines open beneath them", () => {
    render(line);
    const toggle = screen.getByRole("button");
    const closed = toggle.textContent;

    act(() => toggle.click());

    expect(toggle).toHaveAttribute("aria-expanded", "true");
    expect(toggle.textContent).toBe(closed);
    expect(screen.getAllByRole("listitem")).toHaveLength(LINES.length);
    expect(screen.queryByRole("checkbox")).toBeNull();
  });

  it("prints each line's amount, scaled with the servings", () => {
    const { rerender } = render(line);
    const amounts = () => screen.getAllByRole("listitem").map((item) => item.textContent);

    act(() => screen.getByRole("button").click());

    expect(amounts()).toEqual(["200 ml water", "5 g salt", "300 g flour"]);

    const doubled = LINES.map((it) => ({ ...it, amount: it.amount * 2 }));

    rerender(<StepIngredientsLine ingredients={doubled} refs={REFS} systemUsed="metric" />);

    expect(amounts()).toEqual(["400 ml water", "10 g salt", "600 g flour"]);
  });

  it("shows no lines while it is closed", () => {
    render(line);

    expect(screen.getByRole("button")).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByRole("list")).toBeNull();
  });
});
