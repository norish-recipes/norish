/**
 * A range reads "1–2 cups" with an en dash, its unit in the upper amount's plural; a line
 * without one, or from data older than ranges, reads as it always did.
 */
import { ReadonlyIngredientsList } from "@/features/recipes/components/read-only/readonly-ingredients-list";
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import type { UnitsMap } from "@norish/config/zod/server-config";
import units from "@norish/config/units.default.json";

vi.mock("@norish/shared-react/reader", async () =>
  (await import("@/__tests__/helpers/reader-mock")).mockDevicePreferences()
);
vi.mock("@norish/shared-react/recipes", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@norish/shared-react/recipes")>()),
  useAmountDisplayPreference: () => ({ mode: "fraction" }),
}));
vi.mock("@/hooks/use-prefers-reduced-motion", () => ({ usePrefersReducedMotion: () => true }));
vi.mock("@/components/shared/smart-markdown-renderer", () => ({
  default: ({ text }: { text: string }) => <span>{text}</span>,
}));
vi.mock("next-intl", () => ({
  useLocale: () => "en",
  useTranslations: () => (key: string) => key,
}));

const line = (order: number, amount: number, amountMax?: number | null) => ({
  ingredientName: `food ${order}`,
  amount,
  ...(amountMax === undefined ? {} : { amountMax }),
  unit: "cup",
  systemUsed: "metric",
  order,
});

describe("ReadonlyIngredientsList ranges", () => {
  it("shows both ends with an en dash and the upper amount's plural", () => {
    render(
      <ReadonlyIngredientsList
        ingredients={[line(0, 1, 2), line(1, 0.5, 1), line(2, 1, null), line(3, 1)]}
        systemUsed="metric"
        units={units as unknown as UnitsMap}
      />
    );

    const items = screen.getAllByRole("listitem").map((item) => item.textContent);

    expect(items).toEqual([
      expect.stringContaining("1–2cups"),
      expect.stringContaining("½–1cup"),
      expect.stringContaining("1cup"),
      expect.stringContaining("1cup"),
    ]);
    expect(items[2]).not.toContain("–");
    expect(items[3]).not.toContain("–");
  });
});
