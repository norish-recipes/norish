/** The edit panel switched to another grocery while open edits that grocery, not the typed text. */
import type { ReactNode } from "react";
import { EditGrocery } from "@/features/groceries/groceries-list-screen";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import type { GroceryDto } from "@norish/shared/contracts";

const held = vi.hoisted(() => ({
  editingId: "a" as string | null,
  updateGrocery: vi.fn(),
  setEditingGroceryId: vi.fn(),
}));

const grocery = (id: string, name: string) =>
  ({ id, name, amount: null, unit: null, storeId: null, purchaseAmount: null }) as GroceryDto;
const groceries: Record<string, GroceryDto> = {
  a: grocery("a", "Apples"),
  b: grocery("b", "Bread"),
};

vi.mock("next-intl", () => ({
  useTranslations: () => (key: string) => key,
  useLocale: () => "en",
}));
vi.mock("@/hooks/use-unit-formatter", () => ({
  useUnitFormatter: () => ({ formatUnitOnly: (unit: string) => unit }),
}));
vi.mock("@/features/groceries/hooks/use-product-choice", () => ({
  useProductChoice: () => ({ store: null, groceryName: "", commit: vi.fn() }),
}));
vi.mock("../../../../../packages/shared-react/src/groceries/use-groceries-mutations", () => ({
  useGroceriesMutations: () => ({
    deleteGroceries: vi.fn(),
    deleteRecurringGrocery: vi.fn(),
    createRecurringGrocery: vi.fn(),
    updateGrocery: held.updateGrocery,
    updateRecurringGrocery: vi.fn(),
  }),
}));
vi.mock("@norish/shared-react/groceries", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@norish/shared-react/groceries")>()),
  useGroceriesUiStore: (
    select: (s: { editingGroceryId: string | null; setEditingGroceryId: () => void }) => unknown
  ) => select({ editingGroceryId: held.editingId, setEditingGroceryId: held.setEditingGroceryId }),
  useGroceryFor: (id: string | null) => (id ? groceries[id] : undefined),
  useRecurringGroceryFor: () => null,
  useAisleChoice: () => ({ aisles: [], commit: vi.fn() }),
  useRecurrenceDetection: () => ({ detectedPattern: null }),
}));
vi.mock("@/components/Panel/Panel", () => {
  const Panel = ({ children }: { children: ReactNode }) => <div>{children}</div>;

  Panel.Body = ({ children }: { children: ReactNode }) => <div>{children}</div>;
  Panel.Footer = ({ children }: { children: ReactNode }) => <div>{children}</div>;

  return { default: Panel };
});
vi.mock("@/components/shared/action-button", () => ({
  ActionButton: ({ children, onPress }: { children: ReactNode; onPress: () => void }) => (
    <button type="button" onClick={onPress}>
      {children}
    </button>
  ),
  ActionButtonGroup: ({ children, start }: { children: ReactNode; start: ReactNode }) => (
    <div>
      {start}
      {children}
    </div>
  ),
}));
vi.mock("@/features/groceries/components/panels/grocery-recurrence-control", () => ({
  GroceryRecurrenceControl: () => null,
}));
vi.mock("@/features/groceries/components/panels/store-selector", () => ({
  StoreSelector: () => null,
}));
vi.mock("@/features/groceries/components/panels/recurrence-panel", () => ({
  RecurrencePanel: () => null,
}));

describe("EditGroceryPanel", () => {
  it("starts over on the new grocery when it changes while open", () => {
    const { rerender } = render(<EditGrocery stores={[]} />);
    const field = screen.getByPlaceholderText("editPlaceholder") as HTMLInputElement;

    expect(field.value).toBe("Apples");
    fireEvent.change(field, { target: { value: "Green apples" } });
    expect(field.value).toBe("Green apples");

    held.editingId = "b";
    act(() => rerender(<EditGrocery stores={[]} />));

    const next = screen.getByPlaceholderText("editPlaceholder") as HTMLInputElement;

    expect(next.value).toBe("Bread");
    fireEvent.change(next, { target: { value: "Rye bread" } });
    fireEvent.click(screen.getByText("save"));
    expect(held.updateGrocery).toHaveBeenCalledWith("b", "Rye bread", undefined, null);
    expect(held.updateGrocery).not.toHaveBeenCalledWith("b", "Green apples", undefined, null);
  });
});
