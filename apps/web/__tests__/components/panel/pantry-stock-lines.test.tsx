import { PantryStockLines } from "@/components/Panel/consumers/pantry-stock-lines";
import { screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";

import "@testing-library/jest-dom";

import { pantryEntry, renderInEnglish } from "../../helpers/pantry-text";

// Today comes off the clock: the shared hook reads it past a mock of the reader barrel.
vi.useFakeTimers({ toFake: ["Date"], now: new Date(2026, 11, 14, 12) });
vi.mock("@/hooks/use-unit-formatter", () => ({
  useUnitFormatter: () => ({
    formatAmountUnit: (amount: number | null, unit: string | null) =>
      [amount, unit].filter(Boolean).join(" "),
  }),
}));

it("says each entry's amount and date, mid-line", () => {
  renderInEnglish(
    <PantryStockLines
      entries={[
        pantryEntry({ amount: 2, expiryDate: "2026-12-15" }),
        pantryEntry({ id: "p-old", expiryDate: "2026-12-10" }),
        pantryEntry({ id: "p-bare", amount: 6 }),
      ]}
    />
  );
  const lines = [...screen.getByTestId("pantry-stock").children].map((line) => line.textContent);

  expect(lines).toEqual(["2 · expires tomorrow", "Expired Dec 10", "6 · no date"]);
});

it("stays away where no entry says an amount or a date", () => {
  renderInEnglish(<PantryStockLines entries={[pantryEntry(), pantryEntry({ id: "p-2" })]} />);

  expect(screen.queryByTestId("pantry-stock")).not.toBeInTheDocument();
});
