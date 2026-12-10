/** A size word at the front of a counted line is drawn like its unit; the rest of the name is not. */
import { ReadonlyIngredientsList } from "@/features/recipes/components/read-only/readonly-ingredients-list";
import { render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import "@testing-library/jest-dom";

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

const line = (ingredientName: string, amount: number | null, unit: string | null = null) => ({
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

  it("puts the amount before the name, no space inside either part", () => {
    loaded.rules = spellingRules(null);
    render(<ReadonlyIngredientsList ingredients={[line("large eggs", 2)]} systemUsed="metric" />);

    expect(screen.getByText("large").textContent).toBe("large");
    expect(screen.getByText("eggs").textContent).toBe("eggs");
    expect(screen.getByRole("listitem").textContent).toBe("2large eggs");
  });

  it("draws a size after a unit and on a line with no amount", () => {
    loaded.rules = spellingRules(null);
    render(
      <ReadonlyIngredientsList
        ingredients={[line("large shrimp", 1, "cup"), { ...line("large eggs", null), order: 1 }]}
        systemUsed="metric"
      />
    );

    const [shrimp, eggs] = screen.getAllByRole("listitem");

    expect(shrimp!.textContent).toBe("1cuplarge shrimp");
    expect(within(shrimp!).getByText("cup").className).toContain("font-bold text-accent");
    expect(within(shrimp!).getByText("large").className).toContain("font-bold text-accent");
    expect(within(eggs!).getByText("large").className).toContain("font-bold text-accent");
  });

  it("puts no gap between a size and the punctuation after it", () => {
    loaded.rules = spellingRules(null);
    render(<ReadonlyIngredientsList ingredients={[line("large, eggs", 2)]} systemUsed="metric" />);

    const size = screen.getByText("large");

    expect(size.className).toContain("font-bold text-accent");
    // Size and rest share one span, so no flex gap separates them: the text is the original.
    expect(size.parentElement?.textContent).toBe("large, eggs");
  });

  it("leaves a word that goes on plain", () => {
    loaded.rules = spellingRules(null);
    render(
      <ReadonlyIngredientsList ingredients={[line("large-ish eggs", 2)]} systemUsed="metric" />
    );

    expect(screen.getByText("large-ish eggs").className).not.toContain("text-accent");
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

describe("ReadonlyIngredientsList notes", () => {
  it("puts a closing parenthetical on its own line under the name, the stored text unchanged", () => {
    loaded.rules = spellingRules(null);
    render(
      <ReadonlyIngredientsList
        ingredients={[line("chicken thighs (or breast cutlets)", 1, "lb")]}
        systemUsed="metric"
      />
    );

    expect(screen.getByText("chicken thighs")).toBeTruthy();
    expect(screen.getByTestId("ingredient-note")).toHaveTextContent("or breast cutlets");
    expect(screen.getByRole("listitem").textContent).toBe("1lbchicken thighsor breast cutlets");
  });
});

describe("ReadonlyIngredientsList columns", () => {
  it("gives every row an amount and a unit cell, empty or not", () => {
    loaded.rules = spellingRules(null);
    render(
      <ReadonlyIngredientsList
        ingredients={[
          line("flour", 300, "g"),
          { ...line("eggs", 2), order: 1 },
          { ...line("salt", null), order: 2 },
        ]}
        systemUsed="metric"
      />
    );

    const rows = screen.getAllByRole("listitem");
    const cell = (row: HTMLElement, slot: string) =>
      row.querySelector(`[data-slot="ingredient-${slot}"]`)?.textContent;

    expect(rows.map((row) => [cell(row, "amount"), cell(row, "unit")])).toEqual([
      // A rolling figure carries its value once more for screen readers.
      [expect.stringContaining("300"), "g"],
      ["2", ""],
      ["", ""],
    ]);
  });

  it("caps the unit column, and lets a unit wider than that wrap between its words", () => {
    loaded.rules = spellingRules(null);
    render(<ReadonlyIngredientsList ingredients={[line("flour", 1, "g")]} systemUsed="metric" />);

    // jsdom lays nothing out; the E2E measures the columns.
    expect(screen.getByRole("list").className).toContain("fit-content(35%)");
    expect(
      screen.getByRole("listitem").querySelector('[data-slot="ingredient-unit"]')
    ).not.toHaveClass("whitespace-nowrap");
  });
});
