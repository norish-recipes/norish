// @vitest-environment jsdom
import React from "react";
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { layoutAll, measure } from "../../../../__tests__/mocks/measuring-host";

vi.mock("react-native", async () => {
  const { MeasuringHost: Host } = await import("../../../../__tests__/mocks/measuring-host");

  return { View: Host, Text: Host };
});

const { ColumnSplitBar } = await import("../components/split-bar");

const segment = (key: string, weight: number) => ({
  key,
  weight,
  colorClassName: "bg-warning",
  name: key,
  value: `${weight}`,
});
const labels = () => screen.getByTestId("split-label-fat").parentElement!;

describe("ColumnSplitBar", () => {
  it("holds its labels unseen until they are placed", () => {
    measure.held = true;
    render(<ColumnSplitBar label="split" segments={[segment("fat", 1), segment("carbs", 3)]} />);

    expect(labels().className).toContain("opacity-0");
    layoutAll();

    expect(labels().className).not.toContain("opacity-0");
  });
});
