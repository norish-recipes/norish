import { ColumnSplitBar } from "@/features/recipes/components/read-only/split-bar";
import { render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const built = vi.fn();
const segments = () =>
  [3, 1].map((weight) => ({
    key: `w${weight}`,
    weight,
    colorClassName: "bg-warning",
    name: `name ${weight}`,
    value: weight,
  }));

const labels = () => screen.getByText("name 3").parentElement!;

describe("ColumnSplitBar", () => {
  const observer = global.ResizeObserver;

  global.ResizeObserver = class extends observer {
    constructor(callback: ResizeObserverCallback) {
      super(callback);
      built();
    }
  };
  afterEach(() => {
    built.mockClear();
    vi.restoreAllMocks();
  });

  it("keeps its observer across a render that changes nothing it places", () => {
    const view = render(<ColumnSplitBar label="split" segments={segments()} />);

    view.rerender(<ColumnSplitBar label="split" segments={segments()} />);

    expect(built).toHaveBeenCalledOnce();
  });

  it("places nothing while a hidden tab gives the row no width", () => {
    render(<ColumnSplitBar label="split" segments={segments()} />);

    expect(labels().getAttribute("style")).toBeNull();
    expect(labels().parentElement!.getAttribute("style")).toBeNull();
  });

  it("places the labels once the row has a width", () => {
    vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(300);
    render(<ColumnSplitBar label="split" segments={segments()} />);

    expect(labels().style.marginInlineStart).toBe("0px");
    expect(labels().parentElement!.style.flexWrap).toBe("nowrap");
  });
});
