// @vitest-environment jsdom
import { useState } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import type { PantryStock } from "@norish/shared/lib/pantry";

vi.mock("react-native", async () => {
  const { createElement } = await import("react");

  return {
    useWindowDimensions: () => ({ fontScale: 1 }),
    View: ({ children }: { children?: React.ReactNode }) => createElement("div", null, children),
    TextInput: ({
      testID,
      value,
      onChangeText,
    }: {
      testID: string;
      value: string;
      onChangeText: (text: string) => void;
    }) =>
      createElement("input", {
        "data-testid": testID,
        value,
        onChange: (event: { target: { value: string } }) => onChangeText(event.target.value),
      }),
  };
});
vi.mock("react-intl", () => ({
  useIntl: () => ({
    locale: "nl",
    formatMessage: ({ id }: { id: string }) => id,
  }),
}));
vi.mock("@/components/card", () => ({
  Card: ({ children }: { children: React.ReactNode }) => children,
  CardRow: ({ hint, children }: { hint?: string; children: React.ReactNode }) => (
    <div>
      {hint}
      {children}
    </div>
  ),
}));
vi.mock("@/components/slice-row", () => ({ SliceHairline: () => null }));
vi.mock("@/components/switch", () => ({
  Switch: ({
    testID,
    isSelected,
    onSelectedChange,
  }: {
    testID: string;
    isSelected: boolean;
    onSelectedChange: (on: boolean) => void;
  }) => <button data-testid={testID} type="button" onClick={() => onSelectedChange(!isSelected)} />,
}));
vi.mock("@/hooks/use-accent-text-color", () => ({ useAccentTextColor: () => "#000" }));
vi.mock("@/hooks/use-token-color", () => ({ useTokenColor: () => undefined }));
vi.mock("@expo/ui/swift-ui", () => ({
  Host: ({ children }: { children: React.ReactNode }) => children,
  DatePicker: () => <div data-testid="date-picker" />,
}));
vi.mock("@expo/ui/swift-ui/modifiers", () => ({
  accessibilityIdentifier: () => null,
  accessibilityLabel: () => null,
  datePickerStyle: () => null,
  tint: () => null,
}));
vi.mock("@norish/shared-react/reader", () => ({ useToday: () => "2026-12-13" }));
vi.mock("../../../../../../packages/shared-react/src/reader/use-today", () => ({
  useToday: () => "2026-12-13",
}));
vi.mock("@norish/shared-react/recipes", () => ({
  useUnitFormatter: () => ({ formatUnitOnly: (unit: string) => unit }),
}));
vi.mock("@norish/shared-react/groceries", async () => ({
  useStockText:
    // @boundaries-ignore the barrel is mocked here, so the real hook comes by path
    (await import("../../../../../../packages/shared-react/src/groceries/use-stock-text"))
      .useStockText,
  // @boundaries-ignore as above
  ...(await import("../../../../../../packages/shared-react/src/groceries/use-pantry-stock-text")),
}));

const { StockFields } = await import("../components/stock-fields");

const empty: PantryStock = { amount: null, unit: null, expiryDate: null };
const value = (id: string) => (screen.getByTestId(id) as HTMLInputElement).value;

describe("an entry's fields", () => {
  it("reads an amount in the reader's numbers and keeps what is typed", () => {
    const onChange = vi.fn();

    // The sheet holds the stock the fields change.
    function Held() {
      const [stock, setStock] = useState(empty);

      return (
        <StockFields
          stock={stock}
          onChange={(given) => {
            onChange(given);
            setStock((held) => ({ ...held, ...given }));
          }}
        />
      );
    }
    render(<Held />);
    fireEvent.change(screen.getByTestId("pantry-amount"), { target: { value: "1," } });
    fireEvent.change(screen.getByTestId("pantry-amount"), { target: { value: "1,5" } });

    expect(onChange).toHaveBeenLastCalledWith({ amount: 1.5 });
    expect(value("pantry-amount")).toBe("1,5");
  });

  it("follows a value changed from outside, as the add field's text does", () => {
    const { rerender } = render(<StockFields stock={empty} onChange={vi.fn()} />);

    rerender(<StockFields stock={{ ...empty, amount: 12, unit: null }} onChange={vi.fn()} />);

    expect(value("pantry-amount")).toBe("12");
  });

  it("dates an entry today with its switch, and shows the picker only then", () => {
    const onChange = vi.fn();
    const { rerender } = render(<StockFields stock={empty} onChange={onChange} />);

    expect(screen.queryByTestId("date-picker")).toBeNull();
    fireEvent.click(screen.getByTestId("pantry-expiry-switch"));
    expect(onChange).toHaveBeenLastCalledWith({ expiryDate: "2026-12-13" });

    rerender(
      <StockFields calendar stock={{ ...empty, expiryDate: "2026-12-18" }} onChange={onChange} />
    );
    expect(screen.getByTestId("date-picker")).toBeTruthy();
    expect(screen.getByText("vrijdag 18 december")).toBeTruthy();
    fireEvent.click(screen.getByTestId("pantry-expiry-switch"));
    expect(onChange).toHaveBeenLastCalledWith({ expiryDate: null });

    rerender(
      <StockFields calendar stock={{ ...empty, expiryDate: "2027-01-03" }} onChange={onChange} />
    );
    expect(screen.getByText("zondag 3 januari 2027")).toBeTruthy();
  });
});
