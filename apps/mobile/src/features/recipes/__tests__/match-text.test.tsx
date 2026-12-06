// @vitest-environment jsdom
import React from "react";
import { render } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import type { UnitsMap } from "@norish/config/zod/server-config";
import units from "@norish/config/units.default.json";
import { createUnitFormatter } from "@norish/shared/lib/unit-localization";

vi.mock("@/components/highlighted-text", () => ({
  Segments: ({ segments }: { segments: Array<{ text: string }> }) =>
    segments.map((segment) => segment.text).join(""),
}));
vi.mock("react-intl", () => ({
  useIntl: () => ({ locale: "en", formatMessage: ({ id }: { id: string }) => id }),
}));
vi.mock("@norish/shared-react/recipes", () => ({
  useAmountDisplayPreference: () => ({ mode: "fraction" }),
  useUnitFormatter: (locale: string) =>
    createUnitFormatter({ locale, units: units as unknown as UnitsMap }),
}));

const { MatchText } = await import("@/features/recipes/components/match-text");

const shown = (amount: number, amountMax?: number | null) =>
  render(
    <MatchText
      match={{
        field: "ingredients",
        amount,
        ...(amountMax === undefined ? {} : { amountMax }),
        unit: "cup",
        name: "basil",
      }}
      search="basil"
    />
  ).container.textContent;

describe("MatchText", () => {
  it("shows a matched range with an en dash and the upper amount's plural", () => {
    expect(shown(0.5, 1)).toBe("recipes.search.matchIngredient ½–1 cup basil");
    expect(shown(1, 2)).toBe("recipes.search.matchIngredient 1–2 cups basil");
  });

  it("shows a line without a range as before", () => {
    expect(shown(1, null)).toBe("recipes.search.matchIngredient 1 cup basil");
    expect(shown(2)).toBe("recipes.search.matchIngredient 2 cups basil");
  });
});
