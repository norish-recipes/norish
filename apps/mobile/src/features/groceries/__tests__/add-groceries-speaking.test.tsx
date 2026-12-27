// @vitest-environment jsdom
/** Speaking in Add groceries through the real talk and list hooks: only native pieces are drawn as
 * plain DOM, and the recogniser is a fake that the test speaks through. */
import type { ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { PhraseReader } from "@norish/shared-react/groceries";
import recurrence from "@norish/config/recurrence-config.default.json";

type AskedStore = { id: string; name: string; unit: string | null; storeId: string | null };

type Props = {
  children?: ReactNode;
  testID?: string;
  label?: string;
  disabled?: boolean;
  accessibilityLabel?: string;
  onPress?: () => void;
};

const speech = vi.hoisted(() => ({
  locale: ["en-US"] as string[] | null,
  heard: null as null | ((text: string, final: boolean, goesOn: boolean) => void),
}));
const spies = vi.hoisted(() => ({
  addGroceries: vi.fn(),
  /** The server's answer to which Store each row goes to. */
  stores: vi.fn(),
  createGrocery: vi.fn(),
  readPhrase: vi.fn(),
  announce: vi.fn(),
  back: vi.fn(),
  abort: vi.fn(),
  setOptions: vi.fn(),
  focus: vi.fn(),
}));
const state = vi.hoisted(() => ({
  stores: [] as { id: string; name: string }[],
  household: "a",
  reader: "plain" as PhraseReader,
}));

vi.mock("react-native", () => {
  const View = ({ children, testID, accessibilityLabel }: Props) => (
    <div aria-label={accessibilityLabel} data-testid={testID}>
      {children}
    </div>
  );

  return {
    View,
    ScrollView: View,
    Text: ({ children }: Props) => <span>{children}</span>,
    ActivityIndicator: () => null,
    StyleSheet: { absoluteFill: {} },
    AccessibilityInfo: { announceForAccessibility: spies.announce },
    AppState: { currentState: "active", addEventListener: () => ({ remove: () => {} }) },
    Pressable: ({ children, testID, accessibilityLabel, onPress }: Props) => (
      <button aria-label={accessibilityLabel} data-testid={testID} type="button" onClick={onPress}>
        {children}
      </button>
    ),
  };
});
vi.mock("react-native-reanimated", () => import("../../../../__tests__/mocks/reanimated"));
vi.mock("expo-router", () => {
  const navigation = { setOptions: spies.setOptions, isFocused: () => true };
  const router = { back: spies.back };

  return {
    useRouter: () => router,
    useNavigation: () => navigation,
    useIsFocused: () => true,
  };
});
vi.mock("heroui-native", () => ({}));
vi.mock("@/lib/speech", () => ({
  speechLocales: async () => speech.locale,
  speechLanguages: async () => [{ code: "en", name: "English" }],
  askToListen: async () => true,
  mayListen: async () => true,
  speechEnded: async () => {},
  listen: (
    _: readonly string[],
    events: { heard: NonNullable<typeof speech.heard>; ended: (why: "done") => void }
  ) => {
    speech.heard = events.heard;

    return { stop: () => void setTimeout(() => events.ended("done")), abort: spies.abort };
  },
}));
// Offline without Apple Intelligence: the words are read as they are said, unless a test has the
// server read them.
vi.mock("@/hooks/use-on-device-model", () => ({ onDeviceModel: async () => null }));
vi.mock("../hooks/use-phrase-reader", () => ({
  usePhraseReader: () => ({ reader: state.reader, modelLine: null }),
}));
vi.mock("@/lib/preferences/spoken-language-store", () => ({
  loadSpokenLanguage: () => null,
  saveSpokenLanguage: () => {},
}));
vi.mock("@/lib/haptics", () => ({ lightImpact: () => {} }));
vi.mock("@/hooks/use-focus-on-mount", () => ({
  useFocusOnMount: () => ({ current: { focus: spies.focus } }),
}));
vi.mock("@/hooks/use-large-text", () => ({ useLargeText: () => false }));
vi.mock("@/hooks/use-token-color", () => ({ useTokenColor: () => "#000" }));
vi.mock("@/hooks/use-accent-text-color", () => ({ useAccentTextColor: () => "#000" }));
vi.mock("@/hooks/use-foreground", () => ({ useForeground: () => {} }));
vi.mock("../hooks/use-store-color", () => ({ useStoreColor: () => "#000" }));
vi.mock("../hooks/use-after-keyboard", () => ({
  useAfterKeyboard: () => (run: () => void) => run(),
}));
vi.mock("@/lib/i18n/use-text", () => ({
  useText: () => (id: string, values?: Record<string, string>) =>
    values ? `${id} ${Object.values(values).join(" ")}` : id,
}));
vi.mock("react-intl", () => ({
  useIntl: () => ({
    locale: "en",
    formatMessage: ({ id }: { id: string }, values?: Record<string, unknown>) =>
      values ? `${id} ${Object.values(values).join(" ")}` : id,
  }),
}));
vi.mock("@/components/glass", () => ({ GlassSurface: () => null }));
vi.mock("@/components/icon", () => ({ Ionicons: () => null }));
vi.mock("@/components/slice-row", () => ({ SliceHairline: () => null }));
vi.mock("@/components/ingredient-icon", () => ({ IngredientIcon: () => null }));
vi.mock("@/components/choice-menu", () => ({ ChoiceMenu: () => null }));
vi.mock("@/components/completion-bar", () => ({ CompletionBar: () => null }));
vi.mock("../components/settings-refusal", () => ({ SettingsRefusal: () => null }));
vi.mock("@/components/pill-button", () => ({
  PillButton: ({ testID, onPress }: Props) => (
    <button data-testid={testID} type="button" onClick={onPress} />
  ),
}));
vi.mock("@/components/icon-button", () => ({
  iconCircle: () => "",
  IconButton: ({ label, testID, onPress }: Props) => (
    <button aria-label={label} data-testid={testID} type="button" onClick={onPress} />
  ),
}));
vi.mock("@/components/native-menu", () => ({
  NativeMenu: ({
    children,
    items,
    testID,
    onPress,
  }: Props & { items: { key: string; onPress: () => void }[] }) => (
    <div>
      <button data-testid={testID} type="button" onClick={onPress}>
        {children}
      </button>
      {items.map((item) => (
        <button key={item.key} data-testid={item.key} type="button" onClick={item.onPress} />
      ))}
    </div>
  ),
}));
vi.mock("@/components/card", () => ({
  Card: ({ children }: Props) => <div>{children}</div>,
  CardRow: ({ children }: Props) => <div>{children}</div>,
}));
vi.mock("@/components/section-label", () => ({
  SectionLabel: ({ children }: Props) => <h2>{children}</h2>,
}));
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
vi.mock("@/components/sheet", () => ({
  Sheet: ({
    children,
    name,
    confirm,
    onClose,
  }: Props & {
    name: string;
    confirm?: { disabled: boolean; onPress: () => void };
    onClose: () => void;
  }) => (
    <section data-testid={`${name}-sheet`}>
      <button data-testid="close" type="button" onClick={onClose} />
      {confirm ? (
        <button
          data-testid="confirm"
          disabled={confirm.disabled}
          type="button"
          onClick={confirm.onPress}
        />
      ) : null}
      {children}
    </section>
  ),
  SheetBody: ({ children }: Props) => <div>{children}</div>,
  SheetScrollView: ({ children }: Props) => <div>{children}</div>,
}));
vi.mock("../components/form-parts", () => ({
  NameField: ({
    value,
    testID,
    takesLines,
    onChange,
  }: {
    value: string;
    testID: string;
    takesLines?: boolean;
    onChange: (value: string) => void;
  }) => {
    // As on iPhone: only a multiline field keeps a paste's line breaks.
    const Field = takesLines ? "textarea" : "input";

    return (
      <Field
        data-testid={testID}
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
    );
  },
}));
vi.mock("../components/grocery-sheet", () => ({
  StoreChoices: ({
    stores,
    onPick,
  }: {
    stores: { id: string; name: string }[];
    onPick: (id: string | null) => void;
  }) => (
    <>
      <button data-testid="pick-none" type="button" onClick={() => onPick(null)} />
      {stores.map(({ id }) => (
        <button key={id} data-testid={`pick-${id}`} type="button" onClick={() => onPick(id)} />
      ))}
    </>
  ),
  GrocerySheet: ({
    field,
    actions,
    fieldsHidden,
    toAdd,
    trailingRows,
    onOpenStep,
  }: {
    field: ReactNode;
    actions: { confirm: { disabled: boolean; onPress: () => void } };
    fieldsHidden: boolean;
    toAdd: ReactNode;
    trailingRows: ReactNode;
    onOpenStep: () => void;
  }) => (
    <section data-testid="add-grocery-form">
      <button data-testid="open-step" type="button" onClick={onOpenStep} />
      <button
        data-testid="confirm"
        disabled={actions.confirm.disabled}
        type="button"
        onClick={actions.confirm.onPress}
      />
      {field}
      {toAdd}
      {fieldsHidden ? null : <i data-testid="typed-fields" />}
      {trailingRows}
    </section>
  ),
}));
vi.mock("@norish/shared-react/ingredients", () => ({ useIngredientFor: () => null }));
vi.mock("@norish/shared-react/settled-text", () => ({ useSettledText: (text: string) => text }));
vi.mock("@norish/shared-react/recipes", () => ({
  useUnitFormatter: () => ({
    formatUnitOnly: (unit: string) => unit,
    formatAmountUnit: (amount: number | null, unit: string | null) =>
      [amount, unit].filter((part) => part !== null).join(" "),
  }),
}));
// The real list and talk by path, with what reaches the server or the household stubbed.
vi.mock("../../../../../../packages/shared-react/src/config", async () => {
  const { BASE_SPELLING_RULES } = await import("@norish/shared/lib/spelling-keys");

  return {
    useSpellingRules: () => BASE_SPELLING_RULES,
    useUnitsQuery: () => ({ units: {} }),
    useRecurrenceConfigQuery: () => ({ recurrenceConfig: recurrence }),
  };
});
vi.mock("../../../../../../packages/shared-react/src/reader/use-household", () => ({
  useHousehold: () => ({ household: { id: state.household } }),
}));
vi.mock("../../../../../../packages/shared-react/src/trpc", () => ({
  useTRPCClient: () => ({ speech: { readPhrase: { mutate: spies.readPhrase } } }),
  useTRPC: () => ({
    speech: {
      groceryStores: {
        queryOptions: (asked: AskedStore[]) => ({
          queryKey: ["groceryStores", asked],
          queryFn: () => spies.stores(asked),
          retry: false,
        }),
      },
    },
  }),
}));
vi.mock("../../../../../../packages/shared-react/src/groceries/use-stores-query", () => ({
  useStoresQuery: () => ({ stores: state.stores }),
}));
vi.mock("../../../../../../packages/shared-react/src/groceries/use-pantry-query", () => ({
  usePantryQuery: () => ({ items: [] }),
}));
vi.mock("../../../../../../packages/shared-react/src/groceries/use-groceries-mutations", () => ({
  useGroceriesMutations: () => ({ addGroceries: spies.addGroceries }),
}));
vi.mock("@norish/shared-react/groceries", async () => {
  const { useState } = await import("react");

  return {
    // @boundaries-ignore the barrel is mocked here, so the real hooks come by path
    ...(await import("../../../../../../packages/shared-react/src/groceries/use-groceries-to-add")),
    // @boundaries-ignore as above
    ...(await import("../../../../../../packages/shared-react/src/groceries/typed-groceries")),
    // @boundaries-ignore as above
    ...(await import("../../../../../../packages/shared-react/src/groceries/spoken-phrases")),
    // @boundaries-ignore as above
    ...(await import("../../../../../../packages/shared-react/src/groceries/use-talk")),
    // @boundaries-ignore as above
    ...(await import("../../../../../../packages/shared-react/src/groceries/use-just-read")),
    // @boundaries-ignore as above
    ...(await import("../../../../../../packages/shared-react/src/groceries/talk-view")),
    // @boundaries-ignore as above
    ...(await import("../../../../../../packages/shared-react/src/groceries/use-spoken-choice")),
    GROCERY_LOOKUP_DEBOUNCE_MS: 0,
    useAisleChoice: () => ({ aisleId: null, aisles: [], commit: () => {}, setAisleId: () => {} }),
    useGroceriesMutations: () => ({ createGrocery: spies.createGrocery }),
    useGroceryFormState: () => {
      const [itemName, setItemName] = useState("");

      return { itemName, setItemName, confirmedPattern: null, reset: () => setItemName("") };
    },
    useParsedGroceryName: (raw: string) => raw,
    useUsuals: () => ({ chips: [], all: [], add: vi.fn() }),
    useRecurrenceDetection: () => ({ detectedPattern: null }),
    useStoresQuery: () => ({ stores: state.stores }),
    useGroceryCompletions: () => ({ offered: [] }),
  };
});

const { AddGroceriesScreen } = await import("../screens/add-groceries-screen");

const press = (testID: string, at = 0) => fireEvent.click(screen.getAllByTestId(testID)[at]!);
const settle = () => act(() => new Promise((resolve) => setTimeout(resolve, 0)));
const hear = (text: string, final = false) => act(() => speech.heard?.(text, final, false));
const type = (testID: string, value: string) =>
  fireEvent.change(screen.getByTestId(testID), { target: { value } });
const names = () =>
  screen.queryAllByTestId("grocery-to-add-row").map((row) => row.getAttribute("aria-label"));
const stores = () =>
  screen.queryAllByTestId("grocery-to-add-store").map((one) => one.getAttribute("aria-label"));

async function open() {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <AddGroceriesScreen />
    </QueryClientProvider>
  );
  await settle();
}
async function speak() {
  press("add-grocery-mic");
  await settle();
}

describe("speaking in Add groceries on iPhone", () => {
  beforeEach(() => {
    Object.assign(speech, { locale: ["en-US"], heard: null });
    state.reader = "plain";
    state.stores = [
      { id: "market", name: "Market" },
      { id: "bakery", name: "Bakery" },
    ];
    vi.clearAllMocks();
    spies.addGroceries.mockResolvedValue(true);
    spies.stores.mockImplementation(async (asked: AskedStore[]) =>
      asked.map((line) => ({ ...line, storeId: line.name === "milk" ? "market" : null }))
    );
  });

  it("fills the list from lines pasted into the field", async () => {
    await open();
    type("add-grocery-field", "milk\neggs\nbin bags");
    await settle();

    expect(names()).toEqual([
      "groceries.pantry.editEntry milk",
      "groceries.pantry.editEntry eggs",
      "groceries.pantry.editEntry bin bags",
    ]);
    expect((screen.getByTestId("add-grocery-field") as HTMLTextAreaElement).value).toBe("");
  });

  it("adds one food straight away without its trailing comma", async () => {
    await open();
    type("add-grocery-field", "milk, ");
    press("confirm");

    expect(spies.createGrocery).toHaveBeenCalledExactlyOnceWith("milk", null);
  });

  it("has a mic beside the field only where the phone hears a language", async () => {
    speech.locale = null;
    await open();

    expect(screen.queryByTestId("add-grocery-mic")).toBeNull();
  });

  it("fills rows with their Stores and no day, offline too, and Add adds them together", async () => {
    await open();
    await speak();
    expect(screen.getByTestId("pantry-listening")).not.toBeNull();
    hear("two milk until Friday every week", true);
    hear("six eggs", true);

    expect(names()).toEqual([
      "groceries.pantry.editEntry 2 milk",
      "groceries.pantry.editEntry 6 eggs",
    ]);
    await waitFor(() =>
      expect(stores()).toEqual([
        "groceries.mobile.store: Market",
        "groceries.mobile.store: groceries.mobile.noStore",
      ])
    );
    press("confirm");
    await settle();

    expect(spies.addGroceries).toHaveBeenCalledExactlyOnceWith([
      { name: "milk", amount: 2, unit: null, storeId: null },
      { name: "eggs", amount: 6, unit: null, storeId: null },
    ]);
    // Add multiple is on: back at the empty field for the next one.
    expect(screen.getByTestId("add-grocery-form")).not.toBeNull();
    expect(names()).toEqual([]);
    expect(spies.back).not.toHaveBeenCalled();
  });

  it("keeps the list when the view closes, in place of the typed grocery's rows", async () => {
    await open();
    await speak();
    hear("milk", true);
    press("close");

    expect(spies.abort).toHaveBeenCalled();
    expect(names()).toEqual(["groceries.pantry.editEntry milk"]);
    expect(screen.queryByTestId("typed-fields")).toBeNull();

    type("add-grocery-field", "bread");
    expect(screen.getByTestId("typed-fields")).not.toBeNull();
    press("add-grocery-another");
    press("confirm");
    await settle();
    expect(spies.createGrocery).toHaveBeenCalledExactlyOnceWith("bread", null);
    expect(spies.addGroceries).toHaveBeenCalledOnce();
    expect(spies.back).toHaveBeenCalledOnce();
  });

  it("gives one row another Store, and back to where it went before", async () => {
    await open();
    await speak();
    hear("milk and eggs", true);
    press("grocery-to-add-store", 1);
    press("pick-bakery");
    press("grocery-to-add-store", 0);
    press("pick-bakery");
    press("grocery-to-add-store", 0);
    press("pick-none");

    await waitFor(() =>
      expect(stores()).toEqual(["groceries.mobile.store: Market", "groceries.mobile.store: Bakery"])
    );
  });

  it("corrects a row as text, refusing one that names nothing, and removes one", async () => {
    await open();
    await speak();
    hear("two mill and eggs", true);
    press("grocery-to-add-row-menu");
    expect(screen.getByTestId<HTMLInputElement>("correct-grocery-field").value).toBe("2 mill");
    type("correct-grocery-field", "-");
    press("confirm");
    expect(screen.getByTestId("confirm")).toHaveProperty("disabled", true);
    type("correct-grocery-field", "3 milk");
    press("confirm");
    press("remove", 1);

    expect(names()).toEqual(["groceries.pantry.editEntry 3 milk"]);
    await waitFor(() => expect(stores()).toEqual(["groceries.mobile.store: Market"]));
  });

  it("says Automatic while the server has not said, as the typed row, and keeps what isn't added", async () => {
    spies.stores.mockRejectedValue(new Error("offline"));
    spies.addGroceries.mockResolvedValue(false);
    await open();
    await speak();
    hear("milk", true);
    await settle();
    await waitFor(() =>
      expect(stores()).toEqual(["groceries.mobile.store: groceries.mobile.automatic"])
    );
    press("confirm");
    await settle();

    expect(names()).toEqual(["groceries.pantry.editEntry milk"]);
    expect(screen.getByTestId("pantry-listening")).not.toBeNull();
  });

  it("closes once a slow add is in, but not over what was said meanwhile", async () => {
    let added: (all: boolean) => void = () => {};
    const slowly = async () => {
      spies.addGroceries.mockReturnValueOnce(new Promise((resolve) => (added = resolve)));
      press("confirm");
      await settle();
      expect(names()).toEqual([]);
      expect(spies.back).not.toHaveBeenCalled();
    };

    await open();
    press("add-grocery-another");
    await speak();
    hear("milk", true);
    await settle();
    await slowly();
    press("pantry-listen-button");
    await settle();
    hear("eggs", true);
    await act(async () => added(true));
    await settle();
    expect(names()).toEqual(["groceries.pantry.editEntry eggs"]);
    expect(spies.back).not.toHaveBeenCalled();

    await slowly();
    await act(async () => added(true));
    await settle();
    expect(spies.back).toHaveBeenCalledOnce();
  });

  it("stays open where the form's Store was opened while an add was out", async () => {
    let added: (all: boolean) => void = () => {};

    spies.addGroceries.mockReturnValueOnce(new Promise((resolve) => (added = resolve)));
    await open();
    press("add-grocery-another");
    await speak();
    hear("milk", true);
    await settle();
    press("close");
    await settle();
    press("confirm");
    press("open-step");
    await act(async () => added(true));
    await settle();
    expect(spies.back).not.toHaveBeenCalled();
  });

  it("keeps a part that could not be read at Add, with its Try again", async () => {
    state.reader = "server";
    spies.readPhrase
      .mockResolvedValueOnce(["milk"])
      .mockRejectedValueOnce(new Error("down"))
      .mockResolvedValueOnce(["bread"]);
    await open();
    press("add-grocery-another");
    await speak();
    hear("milk", true);
    await settle();
    hear("bread", true);
    await settle();
    press("confirm");
    await settle();
    expect(spies.addGroceries).toHaveBeenCalledOnce();
    expect(spies.back).not.toHaveBeenCalled();
    expect(screen.getByTestId("pantry-unread").textContent).toContain("bread");
    expect(spies.announce).toHaveBeenCalledExactlyOnceWith("groceries.pantry.partUnread");
    press("pantry-try-again");
    await settle();
    expect(names()).toEqual(["groceries.pantry.editEntry bread"]);
  });

  it("shows what is still being read once the view closed, also after Add", async () => {
    let answer: (foods: string[]) => void = () => {};

    state.reader = "server";
    spies.readPhrase
      .mockResolvedValueOnce(["milk"])
      .mockReturnValueOnce(new Promise((resolve) => (answer = resolve)));
    await open();
    press("add-grocery-another");
    await speak();
    hear("milk", true);
    await settle();
    hear("bread", true);
    await settle();
    expect(screen.queryByTestId("pantry-part-out")).toBeNull();
    press("close");
    expect(screen.getByTestId("pantry-part-out").textContent).toContain("bread");
    press("confirm");
    await settle();
    expect(names()).toEqual([]);
    expect(spies.back).not.toHaveBeenCalled();
    expect(screen.getByTestId("pantry-part-out")).not.toBeNull();
    await act(async () => answer(["bread"]));
    await settle();
    expect(names()).toEqual(["groceries.pantry.editEntry bread"]);
    expect(screen.queryByTestId("pantry-part-out")).toBeNull();
  });

  it("leaves the Store out for a household without any", async () => {
    state.stores = [];
    await open();
    await speak();
    hear("milk", true);

    expect(names()).toHaveLength(1);
    expect(stores()).toEqual([]);
  });

  it("opens to the full height while speaking, and fits its content again after", async () => {
    await open();
    await speak();
    expect(spies.setOptions.mock.lastCall![0].sheetAllowedDetents).toEqual([1]);
    press("close");
    expect(spies.setOptions.mock.lastCall![0].sheetAllowedDetents).toBe("fitToContents");
  });
});
