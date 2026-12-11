// @vitest-environment jsdom
import type { ReactNode } from "react";
import { createElement } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

type Header = {
  confirm?: { label: string; onPress?: () => void };
  secondary?: { label: string; destructive?: boolean; onPress: () => void }[];
};

const held = vi.hoisted(() => ({
  mutations: {
    updateGrocery: vi.fn(),
    updateRecurringGrocery: vi.fn(),
    createRecurringGrocery: vi.fn(),
    deleteGroceries: vi.fn(),
    deleteRecurringGrocery: vi.fn(),
  },
  back: vi.fn(),
  grocery: { id: "g1", name: "milk", amount: null, unit: null, storeId: null } as {
    id: string;
    name: string;
    amount: number | null;
    unit: string | null;
    storeId: string | null;
  },
  unitsLoaded: true,
}));

vi.mock("@/lib/window-layout", () => ({ useWindowSize: () => ({ width: 402, height: 874 }) }));
vi.mock("@/components/side-bar-items", () => ({
  PageActionBarItem: () => null,
  useTimerBarItems: () => [],
}));
vi.mock("react-native", () => ({ Text: () => null }));
vi.mock("heroui-native", () => ({ Skeleton: () => null }));
vi.mock("react-intl", () => ({
  useIntl: () => ({ locale: "en", formatMessage: ({ id }: { id: string }) => id }),
}));
vi.mock("expo-router", () => ({
  useLocalSearchParams: () => ({ id: "g1" }),
  useRouter: () => ({ back: held.back }),
}));
vi.mock("@/components/card", () => ({ CardRow: () => null }));
vi.mock("@/components/sheet", () => ({ Sheet: () => null, SheetBody: () => null }));
vi.mock("../components/grocery-sheet", () => ({
  // The header actions the screen hands the sheet, pressed by their own ids.
  GrocerySheet: ({ actions, field }: { actions: Header; field: ReactNode }) =>
    createElement(
      "div",
      null,
      field,
      ...(actions.secondary ?? []).map((action) =>
        createElement("button", {
          key: action.label,
          "data-testid": action.label,
          "data-destructive": String(action.destructive),
          onClick: action.onPress,
        })
      ),
      createElement("button", { "data-testid": "save", onClick: actions.confirm?.onPress })
    ),
}));
vi.mock("../components/form-parts", () => ({
  NameField: ({ value, onChange }: { value: string; onChange: (text: string) => void }) =>
    createElement("input", {
      "data-testid": "name",
      value,
      onChange: (event: { target: { value: string } }) => onChange(event.target.value),
    }),
}));
vi.mock("../components/product-row", () => ({ ProductRow: () => null }));
vi.mock("../components/product-step", () => ({ ProductStep: () => null }));
vi.mock("../hooks/use-pack-size-words", () => ({ usePackSizeWords: () => [] }));
vi.mock("@norish/shared-react/ingredients", () => ({ useIngredientFor: () => null }));
// The real formatter hook reads the default units map (or `{}` while it loads); the save is real.
vi.mock("@norish/shared-react/config", async () => {
  const { default: units } = await import("@norish/config/units.default.json");

  return { useUnitsQuery: () => ({ units: held.unitsLoaded ? units : {} }) };
});
vi.mock("@norish/shared-react/reader", () => ({ useDevicePreference: () => ["abbreviated"] }));
vi.mock("../../../../../../packages/shared-react/src/groceries/use-groceries-mutations", () => ({
  useGroceriesMutations: () => held.mutations,
}));
vi.mock("@norish/shared-react/settled-text", () => ({ useSettledText: (text: string) => text }));
vi.mock("@norish/shared-react/groceries", async (importOriginal) => ({
  lineOf: () => ({}),
  useAisleChoice: () => ({ aisleId: null, aisles: [], setAisleId: vi.fn(), commit: vi.fn() }),
  useGroceriesQuery: () => ({ isLoading: false, getRecipeNameForGrocery: () => null }),
  useGroceryEdit: (await importOriginal<typeof import("@norish/shared-react/groceries")>())
    .useGroceryEdit,
  useGroceryFor: () => held.grocery,
  useGroceryPrice: () => ({ status: "none" }),
  useParsedGroceryName: (name: string) => name,
  useProductChoice: () => ({
    choice: null,
    linkedProduct: null,
    linkPending: false,
    setChoice: vi.fn(),
    commit: vi.fn(),
  }),
  useProductField: () => ({ picked: null, hasTypedPrice: false, unlinked: false }),
  useRecurrenceDetection: () => ({ detectedPattern: null }),
  useRecurringGroceryFor: () => null,
  GROCERY_LOOKUP_DEBOUNCE_MS: 0,
  useStoresQuery: () => ({ stores: [] }),
}));

const { EditGroceryScreen } = await import("../screens/edit-grocery-screen");

describe("EditGroceryScreen", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    held.grocery = { id: "g1", name: "milk", amount: null, unit: null, storeId: null };
    held.unitsLoaded = true;
  });

  it("deletes the grocery and closes from its Delete bin, never from Save", () => {
    render(<EditGroceryScreen />);
    const del = screen.getByTestId("common.actions.delete");

    expect(del.dataset.destructive).toBe("true");
    expect(held.mutations.deleteGroceries).not.toHaveBeenCalled();

    fireEvent.click(del);

    expect(held.mutations.deleteGroceries).toHaveBeenCalledExactlyOnceWith(["g1"]);
    expect(held.back).toHaveBeenCalledOnce();
    expect(held.mutations.updateGrocery).not.toHaveBeenCalled();
  });

  it("starts the name field on the unit as the person's language shows it", () => {
    held.grocery = { id: "g1", name: "Öl", amount: 2, unit: "tablespoon", storeId: null };
    render(<EditGroceryScreen />);

    expect(screen.getByTestId("name")).toHaveProperty("value", "2 tbsp Öl");
  });

  it("follows its start text while the units load, and writes nothing saved untouched", () => {
    held.grocery = { id: "g1", name: "Öl", amount: 2, unit: "tablespoon", storeId: null };
    held.unitsLoaded = false;
    const { rerender } = render(<EditGroceryScreen />);

    expect(screen.getByTestId("name")).toHaveProperty("value", "2 tablespoon Öl");

    held.unitsLoaded = true;
    rerender(<EditGroceryScreen />);
    expect(screen.getByTestId("name")).toHaveProperty("value", "2 tbsp Öl");

    fireEvent.click(screen.getByTestId("save"));
    expect(held.mutations.updateGrocery).not.toHaveBeenCalled();
  });

  it("saves a changed text", () => {
    held.grocery = { id: "g1", name: "Öl", amount: 2, unit: "tablespoon", storeId: null };
    render(<EditGroceryScreen />);

    fireEvent.change(screen.getByTestId("name"), { target: { value: "3 tbsp Öl" } });
    fireEvent.click(screen.getByTestId("save"));

    expect(held.mutations.updateGrocery).toHaveBeenCalledWith("g1", "3 tbsp Öl", undefined, null);
  });

  it("writes nothing when saved with the text unchanged, so a unit the map lacks stays", () => {
    held.grocery = { id: "g1", name: "eggs", amount: 2, unit: "Trays", storeId: null };
    render(<EditGroceryScreen />);

    fireEvent.click(screen.getByTestId("save"));

    expect(held.mutations.updateGrocery).not.toHaveBeenCalled();
    expect(held.back).toHaveBeenCalledOnce();
  });
});
