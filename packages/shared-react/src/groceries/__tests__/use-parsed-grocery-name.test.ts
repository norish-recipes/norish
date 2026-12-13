import { renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { useParsedGroceryName } from "../use-parsed-grocery-name";

vi.mock("../../config", async () => {
  const { default: units } = await import("@norish/config/units.default.json");

  return { useUnitsQuery: () => ({ units }) };
});

describe("useParsedGroceryName", () => {
  it.each([
    ["2 kg oude kaas", "oude kaas"],
    ["Eggs:", "Eggs:"],
    ["For the kids", "For the kids"],
    ["  ", ""],
  ])("names %j as %j, never as a heading", (raw, name) => {
    expect(renderHook(() => useParsedGroceryName(raw)).result.current).toBe(name);
  });

  it("reads an edited line's own unit as the save does, one the map does not know too", () => {
    const line = { unit: "trossen", name: "tomaten" };

    for (const raw of ["5trossen tomaten", "5 trossen tomaten", "5 trossen"]) {
      expect(renderHook(() => useParsedGroceryName(raw, line)).result.current).toBe("tomaten");
    }
  });
});
