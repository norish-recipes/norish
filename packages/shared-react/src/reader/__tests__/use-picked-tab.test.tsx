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
});
