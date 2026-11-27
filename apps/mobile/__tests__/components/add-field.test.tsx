// @vitest-environment jsdom
import type { ReactNode } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("react-native", () => ({
  View: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/icon-button", () => ({
  IconButton: ({
    testID,
    field,
    disabled,
    onPress,
  }: {
    testID: string;
    field?: boolean;
    disabled?: boolean;
    onPress: () => void;
  }) => <button data-field={field} data-testid={testID} disabled={disabled} onClick={onPress} />,
}));
vi.mock("@/components/sheet-input", () => ({
  SheetInput: ({
    testID,
    value,
    onSubmitEditing,
  }: {
    testID: string;
    value: string;
    onSubmitEditing: () => void;
  }) => (
    <input
      data-testid={testID}
      defaultValue={value}
      onKeyDown={(event) => event.key === "Enter" && onSubmitEditing()}
    />
  ),
}));

const { AddField } = await import("@/components/add-field");

const show = (canAdd: boolean, onAdd = vi.fn()) => {
  render(
    <AddField
      addLabel="Add"
      addTestID="add"
      canAdd={canAdd}
      testID="field"
      value="x"
      onAdd={onAdd}
    />
  );

  return onAdd;
};

describe("AddField", () => {
  it("puts a field-sized button beside the field, which adds", () => {
    const onAdd = show(true);

    expect(screen.getByTestId("add").getAttribute("data-field")).toBe("true");
    fireEvent.click(screen.getByTestId("add"));
    expect(onAdd).toHaveBeenCalledTimes(1);
  });

  it("adds on Return while it can", () => {
    const onAdd = show(true);

    fireEvent.keyDown(screen.getByTestId("field"), { key: "Enter" });
    expect(onAdd).toHaveBeenCalledTimes(1);
  });

  it("disables the button and ignores Return while it cannot add", () => {
    const onAdd = show(false);

    expect((screen.getByTestId("add") as HTMLButtonElement).disabled).toBe(true);
    fireEvent.keyDown(screen.getByTestId("field"), { key: "Enter" });
    expect(onAdd).not.toHaveBeenCalled();
  });
});
