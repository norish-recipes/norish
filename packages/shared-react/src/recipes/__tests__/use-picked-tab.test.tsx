// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { recipeTabs } from "../recipe-tabs";
import { usePickedTab } from "../use-picked-tab";

const all = recipeTabs([]);

describe("usePickedTab", () => {
  it("opens on the first tab, keeps the pick, and falls back when its tab is gone", () => {
    const { result, rerender } = renderHook((tabs) => usePickedTab(tabs), { initialProps: all });

    expect(result.current[0]).toBe("ingredients");

    act(() => result.current[1]("info"));
    expect(result.current[0]).toBe("info");

    rerender(all.filter((tab) => tab.key !== "info"));
    expect(result.current[0]).toBe("ingredients");

    rerender([]);
    expect(result.current[0]).toBeUndefined();
  });

  it("stays on the tab it opened on when one appears before it", () => {
    const steps = all.filter((tab) => tab.key === "steps");
    const { result, rerender } = renderHook((tabs) => usePickedTab(tabs), { initialProps: steps });

    rerender(all);
    expect(result.current[0]).toBe("steps");
  });

  it("stays on the fallback when the tab it had comes back", () => {
    const { result, rerender } = renderHook((tabs) => usePickedTab(tabs), { initialProps: all });

    act(() => result.current[1]("steps"));
    rerender(all.filter((tab) => tab.key !== "steps"));
    expect(result.current[0]).toBe("ingredients");

    rerender(all);
    expect(result.current[0]).toBe("ingredients");
  });
});
