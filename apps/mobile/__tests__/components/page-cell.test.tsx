// @vitest-environment jsdom
import React from "react";
import { PageCell } from "@/components/drag-list/drag-list";
import { render } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("react-native", async () => {
  const { createElement } = await import("react");

  return {
    View: ({ children, collapsable }: { children: React.ReactNode; collapsable?: boolean }) =>
      createElement("div", { "data-collapsable": String(collapsable ?? true) }, children),
  };
});
vi.mock("react-native-reanimated", async () => ({
  ...(await import("../mocks/reanimated")),
  default: { createAnimatedComponent: () => () => null },
  cubicBezier: () => "",
}));
vi.mock("react-native-gesture-handler", () => ({}));
vi.mock("react-native-worklets", () => ({ scheduleOnRN: () => {}, scheduleOnUI: () => {} }));
vi.mock("@/components/fold-columns", () => ({ FoldColumns: () => null }));
vi.mock("@/lib/haptics", () => ({ mediumImpact: () => {}, lightImpact: () => {} }));

describe("PageCell", () => {
  // A lift turns off maintainVisibleContentPosition, which would let Fabric flatten the cell and
  // move the held row to another parent, cancelling the drag.
  it("is never flattened", () => {
    const { container } = render(
      <PageCell item={{ key: "a", start: 0, split: 0, end: 0 }}>row</PageCell>
    );

    expect(container.querySelector("div")!.dataset.collapsable).toBe("false");
  });
});
