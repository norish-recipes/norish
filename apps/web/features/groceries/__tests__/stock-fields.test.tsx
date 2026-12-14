import { useState } from "react";
import { StockFields } from "@/features/groceries/components/pantry/stock-fields";
import { fireEvent, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import "@testing-library/jest-dom";

import type { PantryStock } from "@norish/shared/lib/pantry";

import { renderInEnglish } from "../../../__tests__/helpers/pantry-text";

vi.mock("@/hooks/use-unit-formatter", () => ({
  useUnitFormatter: () => ({ formatUnitOnly: (unit: string) => unit }),
}));

const changed = vi.fn();

function Form({ initial }: { initial: PantryStock }) {
  const [stock, setStock] = useState(initial);

  return (
    <>
      <StockFields
        {...stock}
        onChange={(given) => {
          changed(given);
          setStock((held) => ({ ...held, ...given }));
        }}
      />
      <button type="button" onClick={() => setStock({ amount: 9, unit: null, expiryDate: null })}>
        outside
      </button>
    </>
  );
}

const show = (over: Partial<PantryStock> = {}) =>
  renderInEnglish(<Form initial={{ amount: null, unit: null, expiryDate: null, ...over }} />);
const amount = () => screen.getByLabelText("Amount");
const type = (field: HTMLElement, value: string) => fireEvent.change(field, { target: { value } });

beforeEach(() => changed.mockClear());

describe("StockFields", () => {
  it("reads a comma as a decimal, and keeps the text as typed", () => {
    show();
    type(amount(), "1,50");

    expect(changed).toHaveBeenLastCalledWith({ amount: 1.5 });
    expect(amount()).toHaveValue("1,50");
  });

  it("marks an amount that is no number, and clears it with the text", () => {
    show();
    type(amount(), "two");
    expect(amount()).toHaveAttribute("aria-invalid", "true");

    type(amount(), " ");
    expect(changed).toHaveBeenLastCalledWith({ amount: null });
    expect(amount()).not.toHaveAttribute("aria-invalid", "true");
  });

  it("shows a value that changed from outside", () => {
    show({ amount: 2 });
    type(amount(), "3");
    fireEvent.click(screen.getByText("outside"));

    expect(amount()).toHaveValue("9");
  });

  it("takes a unit, trimmed, or none", () => {
    show();
    const unit = screen.getByLabelText("Unit");

    type(unit, " jar ");
    expect(changed).toHaveBeenLastCalledWith({ unit: "jar" });
    type(unit, "");
    expect(changed).toHaveBeenLastCalledWith({ unit: null });
  });

  it("takes a date as its calendar day", () => {
    show({ expiryDate: "2026-12-20" });
    fireEvent.keyDown(screen.getByRole("spinbutton", { name: /day/i }), { key: "ArrowUp" });

    expect(changed).toHaveBeenLastCalledWith({ expiryDate: "2026-12-21" });
  });
});
