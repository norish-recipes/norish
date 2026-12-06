/** A size word at the front of a counted line is drawn like its unit; the rest of the name is not. */
import { ReadonlyIngredientsList } from "@/features/recipes/components/read-only/readonly-ingredients-list";
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { spellingRules } from "@norish/shared/lib/spelling-keys";

const loaded = vi.hoisted(() => ({ rules: null as unknown }));

vi.mock("@norish/shared-react/config", () => ({ useLoadedSpellingRules: () => loaded.rules }));
vi.mock("@norish/shared-react/reader", async () =>
  (await import("@/__tests__/helpers/reader-mock")).mockDevicePreferences()
);
vi.mock("@norish/shared-react/recipes", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@norish/shared-react/recipes")>()),
  useAmountDisplayPreference: () => ({ mode: "decimal" }),
}));
vi.mock("@/hooks/use-unit-formatter", () => ({
  useUnitFormatter: () => ({ formatUnitOnly: (unit: string) => unit }),
}));
vi.mock("@/components/shared/smart-markdown-renderer", () => ({
  default: ({ text }: { text: string }) => <span>{text}</span>,
}));
vi.mock("next-intl", () => ({
  useLocale: () => "en",
  useTranslations: () => (key: string) => key,
}));

const line = (ingredientName: string, amount: number, unit: string | null = null) => ({
  ingredientName,
  amount,
  unit,
  systemUsed: "metric",
  order: 0,
});

describe("ReadonlyIngredientsList sizes", () => {
  it("draws the size like a unit and leaves the rest of the name", () => {
    loaded.rules = spellingRules(null);
    render(<ReadonlyIngredientsList ingredients={[line("large eggs", 2)]} systemUsed="metric" />);

    expect(screen.getByText("large").className).toContain("font-bold text-accent");
    expect(screen.getByText("eggs").className).not.toContain("text-accent");
  });

  it("keeps the words in order with no space inside either part", () => {
    loaded.rules = spellingRules(null);
    render(<ReadonlyIngredientsList ingredients={[line("large eggs", 2)]} systemUsed="metric" />);

    expect(screen.getByText("large").textContent).toBe("large");
    expect(screen.getByText("eggs").textContent).toBe("eggs");
    expect(screen.getByRole("listitem").textContent).toBe("2largeeggs");
  });

  it("leaves a name whose first token only starts with a size plain", () => {
    loaded.rules = spellingRules(null);
    render(<ReadonlyIngredientsList ingredients={[line("large, eggs", 2)]} systemUsed="metric" />);

    expect(screen.getByText("large, eggs").className).not.toContain("text-accent");
  });

  it("draws a public share's sizes from the rules it is given", () => {
    loaded.rules = null;
    render(
      <ReadonlyIngredientsList
        ingredients={[line("jumbo eggs", 2)]}
        sizeRules={{ sizes: new Set(["jumbo"]) }}
        systemUsed="metric"
        units={{}}
      />
    );

    expect(screen.getByText("jumbo").className).toContain("font-bold text-accent");
  });

  it("draws a unit as it did", () => {
    loaded.rules = spellingRules(null);
    render(
      <ReadonlyIngredientsList ingredients={[line("olive oil", 1, "tbsp")]} systemUsed="metric" />
    );

    expect(screen.getByText("tbsp").className).toContain("font-bold text-accent");
    expect(screen.getByText("olive oil")).toBeTruthy();
  });

  it("shows the name plain until the words have loaded", () => {
    loaded.rules = null;
    render(<ReadonlyIngredientsList ingredients={[line("large eggs", 2)]} systemUsed="metric" />);

    expect(screen.getByText("large eggs")).toBeTruthy();
  });
});
