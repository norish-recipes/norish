/** The Panel's date field, as an entry's Expiry Date and a planned recipe's day use it. */
import type { ReactNode } from "react";
import { PanelDateField } from "@/components/shared/panel-date-field";
import { CalendarDate, parseDate } from "@internationalized/date";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import "@testing-library/jest-dom";

vi.mock("@/components/Panel/Panel", () => ({
  PanelPortal: ({ children }: { children: ReactNode }) => children,
}));

const day = parseDate("2026-12-14");
const segment = (name: RegExp) => screen.getByRole("spinbutton", { name });

describe("PanelDateField", () => {
  it("shows its label and day, and sends the day under its name", () => {
    const { container } = render(
      <PanelDateField isRequired label="Date" name="planned-date" value={day} onChange={vi.fn()} />
    );

    expect(screen.getByText("Date")).toBeInTheDocument();
    expect(segment(/day/i)).toHaveAttribute("aria-valuenow", "14");
    expect(container.querySelector("input[name=planned-date]")).toHaveValue("2026-12-14");
  });

  it("is required only where asked", () => {
    const field = (isRequired?: boolean) => (
      <PanelDateField
        isRequired={isRequired}
        label="Date"
        name="date"
        value={day}
        onChange={vi.fn()}
      />
    );
    const { container, rerender } = render(field(true));
    const required = () => container.querySelector("[data-required=true]");

    expect(required()).toBeInTheDocument();
    rerender(field());
    expect(required()).not.toBeInTheDocument();
  });

  it("gives the day typed into it", () => {
    const onChange = vi.fn();

    render(<PanelDateField label="Date" name="date" value={day} onChange={onChange} />);
    fireEvent.keyDown(segment(/day/i), { key: "ArrowUp" });

    expect(onChange).toHaveBeenCalledWith(new CalendarDate(2026, 12, 15));
  });

  it("picks a day from its calendar", () => {
    const onChange = vi.fn();

    render(<PanelDateField label="Date" name="date" value={day} onChange={onChange} />);
    fireEvent.click(screen.getByRole("button"));
    fireEvent.click(screen.getByRole("button", { name: /December 24, 2026/ }));

    expect(onChange).toHaveBeenCalledWith(new CalendarDate(2026, 12, 24));
  });
});
