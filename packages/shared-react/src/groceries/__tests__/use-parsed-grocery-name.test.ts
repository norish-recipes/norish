import { renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { useParsedGroceryName } from "../use-parsed-grocery-name";

const saved = vi.hoisted(() => ({ locale: null as string | null }));

vi.mock("../../reader", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../reader")>()),
  useSavedLocale: () => saved.locale,
}));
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

  it("reads the name in the saved language", () => {
    // Only Spanish joins "2 a 3" as a range; English leaves "a 3" in the name.
    saved.locale = "es";
    expect(renderHook(() => useParsedGroceryName("2 a 3 tomates")).result.current).toBe("tomates");
    saved.locale = "en";
    expect(renderHook(() => useParsedGroceryName("2 a 3 tomates")).result.current).toBe(
      "a 3 tomates"
    );
    saved.locale = null;
  });
});
