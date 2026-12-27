// @vitest-environment jsdom
/** The add sheet's Completions: the sheet's bottom row, directly above the keyboard. */
import type { ReactNode } from "react";
import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const createGrocery = vi.hoisted(() => vi.fn());
const offered = vi.hoisted(() => ({
  usuals: [] as { name: string; onList: boolean }[],
  repeat: null as object | null,
}));

type Box = { children?: ReactNode; testID?: string; className?: string };

vi.mock("react-native", () => ({
  View: ({ children, testID, className }: Box) => (
    <div className={className} data-testid={testID}>
      {children}
    </div>
  ),
  Text: ({ children }: Box) => <span>{children}</span>,
  ScrollView: ({ children }: Box) => <div>{children}</div>,
}));
vi.mock("@/components/glass", () => ({ GlassSurface: () => null }));
vi.mock("@/components/pressable-scale", () => ({
  PressableScale: ({
    children,
    onPress,
    accessibilityLabel,
    className,
  }: Box & { onPress?: () => void; accessibilityLabel?: string }) => (
    <button aria-label={accessibilityLabel} className={className} onClick={onPress}>
      {children}
    </button>
  ),
}));
vi.mock("@/lib/i18n/use-text", () => ({
  useText: () => (id: string, values?: Record<string, string>) =>
    values ? `${id}(${Object.values(values).join()})` : id,
}));
vi.mock("react-intl", () => ({
  useIntl: () => ({ formatMessage: ({ id }: { id: string }) => id }),
}));
vi.mock("expo-router", () => {
  const navigation = { setOptions: vi.fn(), isFocused: () => true };

  return { useRouter: () => ({ back: vi.fn() }), useNavigation: () => navigation };
});
vi.mock("heroui-native", () => ({}));
// Speaking has tests of its own: here no phone hears a language, and nothing waits on the list.
vi.mock("@/components/icon-button", () => ({ IconButton: () => null }));
vi.mock("@/components/sheet", () => ({ Sheet: () => null }));
vi.mock("../components/grocery-row-step", () => ({ GroceryRowStep: () => null }));
vi.mock("../components/groceries-to-add", () => ({ GroceriesToAdd: () => null }));
vi.mock("../components/listening-view", () => ({ ListeningView: () => null }));
vi.mock("../hooks/use-after-keyboard", () => ({
  useAfterKeyboard: () => (run: () => void) => run(),
}));
vi.mock("../hooks/use-listening", () => ({ useListening: () => ({ parts: [] }) }));
vi.mock("../hooks/use-spoken-language", () => ({ useSpokenLanguage: () => ({ locales: null }) }));
vi.mock("@norish/shared-react/recipes", () => ({
  useUnitFormatter: () => ({ formatUnitOnly: (unit: string) => unit }),
}));
vi.mock("@/components/card", () => ({ CardRow: () => null }));
vi.mock("@/components/switch", () => ({ Switch: () => null }));
vi.mock("@/hooks/use-focus-on-mount", () => ({ useFocusOnMount: () => ({ current: null }) }));
vi.mock("@norish/shared-react/ingredients", () => ({ useIngredientFor: () => null }));
vi.mock("@norish/shared-react/settled-text", () => ({ useSettledText: (text: string) => text }));
vi.mock("../components/usuals", () => ({
  UsualsRow: () => <div data-testid="usuals-row" />,
  UsualsList: () => null,
}));
const fill = vi.fn((_foods: readonly string[]) => "");
vi.mock("@norish/shared-react/groceries", async () => {
  const { useState } = await import("react");

  return {
    // @boundaries-ignore the barrel is mocked here, so the real function comes by path
    ...(await import("../../../../../../packages/shared-react/src/groceries/typed-groceries")),
    GROCERY_LOOKUP_DEBOUNCE_MS: 0,
    useAisleChoice: () => ({ aisleId: null, aisles: [], commit: vi.fn(), setAisleId: vi.fn() }),
    useGroceriesMutations: () => ({ createGrocery, createRecurringGrocery: vi.fn() }),
    useGroceryFormState: () => {
      const [itemName, setItemName] = useState("");

      const reset = () => setItemName("");

      return { itemName, setItemName, confirmedPattern: offered.repeat, reset };
    },
    useParsedGroceryName: (raw: string) => raw,
    useUsuals: () => ({ chips: offered.usuals, all: offered.usuals, add: vi.fn() }),
    useRecurrenceDetection: () => ({ detectedPattern: null }),
    useGroceriesToAdd: () => ({
      rows: [],
      lines: [],
      canSave: false,
      read: (text: string) => text.split(/\r?\n|, /).filter(Boolean),
      fill,
      add: (typed: (() => void) | null, saved: () => void) => {
        typed?.();
        saved();
      },
    }),
    useStoresQuery: () => ({ stores: [] }),
    // The hook keeps the typed amount (its own tests); "2 mi" offers "2 milk", "2 mil" none.
    useGroceryCompletions: (raw: string) => ({
      offered: raw === "2 mi" ? [{ text: "Milk", fill: "2 milk" }] : [],
      ghost: null,
    }),
  };
});
vi.mock("../components/form-parts", () => ({
  NameField: ({
    value,
    completes,
    onChange,
    onFocus,
    onBlur,
  }: {
    value: string;
    completes?: boolean;
    onChange: (value: string) => void;
    onFocus?: () => void;
    onBlur?: () => void;
  }) => (
    <input
      data-completes={String(completes)}
      data-testid="add-grocery-field"
      value={value}
      onBlur={onBlur}
      onChange={(event) => onChange(event.target.value)}
      onFocus={onFocus}
    />
  ),
}));
vi.mock("../components/grocery-sheet", () => ({
  StoreChoices: () => null,
  GrocerySheet: ({
    field,
    toAdd,
    keyboardBar,
  }: {
    field: ReactNode;
    toAdd: ReactNode;
    keyboardBar: ReactNode;
  }) => (
    <div>
      {field}
      {toAdd}
      <div data-testid="sheet-bottom">{keyboardBar}</div>
    </div>
  ),
}));

const { AddGroceriesScreen } = await import("../screens/add-groceries-screen");
const field = () => screen.getByTestId<HTMLInputElement>("add-grocery-field");
const type = (text: string) => fireEvent.change(field(), { target: { value: text } });
const row = () => screen.queryByTestId("grocery-completions");

describe("AddGroceriesScreen Completions", () => {
  beforeEach(() => {
    createGrocery.mockClear();
    fill.mockClear();
  });

  it("fills the list from a paste with line breaks, one food staying in the field", () => {
    render(<AddGroceriesScreen />);
    // A DOM input drops line breaks, so the comma list stands in for what several lines read as.
    type("milk\u2028");
    expect(field().value).toBe("milk\u2028");
    expect(fill).not.toHaveBeenCalled();

    type("milk, eggs\u2028");
    expect(fill).toHaveBeenCalledWith(["milk", "eggs\u2028"]);
    expect(field().value).toBe("");
    expect(createGrocery).not.toHaveBeenCalled();
  });

  it("fills the whole text, amount kept, and adds nothing", () => {
    render(<AddGroceriesScreen />);
    fireEvent.focus(field());
    type("2 mi");

    expect(screen.getByRole("button").textContent).toBe("Milk");
    fireEvent.click(screen.getByLabelText("common.completions.fill(2 milk)"));

    expect(field().value).toBe("2 milk");
    expect(createGrocery).not.toHaveBeenCalled();
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("is the sheet's bottom row, with the field's own predictions off, gone when nothing matches", () => {
    render(<AddGroceriesScreen />);
    fireEvent.focus(field());

    expect(field().dataset.completes).toBe("true");
    type("2 mi");
    expect(screen.getByTestId("sheet-bottom").textContent).toBe("Milk");
  });

  it("keeps its row while the field is focused and nothing matches, so the sheet holds its size", () => {
    render(<AddGroceriesScreen />);
    fireEvent.focus(field());
    type("2 mi");
    type("2 mix");

    expect(row()).not.toBeNull();
    expect(row()?.textContent).toBe("");
  });

  it("shows names only while the field is focused", () => {
    render(<AddGroceriesScreen />);
    type("2 mi");
    expect(row()).toBeNull();

    fireEvent.focus(field());
    expect(row()?.textContent).toBe("Milk");

    fireEvent.blur(field());
    expect(row()).toBeNull();
  });

  it("keeps the chips at their own width, in a row that scrolls", () => {
    render(<AddGroceriesScreen />);
    fireEvent.focus(field());
    type("2 mi");

    expect(screen.getByRole("button").className).toContain("flex-none");
  });
});

describe("AddGroceriesScreen usuals", () => {
  const usuals = () => screen.queryByTestId("usuals-row");
  const room = () => screen.queryByTestId("usuals-room");

  beforeEach(() => {
    offered.usuals = [{ name: "milk", onList: false }];
    offered.repeat = null;
  });

  it("offers none while a repeat is set", () => {
    offered.repeat = { rule: "week", interval: 1 };
    render(<AddGroceriesScreen />);

    expect(usuals()).toBeNull();
  });

  it("keeps the row's room while it shows none, so the sheet holds its height", () => {
    const { unmount } = render(<AddGroceriesScreen />);

    expect(usuals()).not.toBeNull();
    expect(room()).toBeNull();

    type("m");
    expect(usuals()).toBeNull();
    expect(room()).not.toBeNull();
    unmount();

    // The last one tapped, and a household without history.
    offered.usuals = [];
    render(<AddGroceriesScreen />);
    expect(room()).not.toBeNull();
  });
});
