// @vitest-environment jsdom
/** The Add sheet, its scanner and its entry step through their real tiles, list and hook: only
 * native pieces are drawn as plain DOM, and the camera is a fake that the test reads codes into. */
import type { BarcodeScanningResult } from "expo-camera";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { fakeAppleModel } from "../../../../__tests__/mocks/apple-model";
import { pantryAddStart, pantryEntry, usePantryAddSheet } from "../utils/pantry-add-requests";

type Props = {
  children?: React.ReactNode;
  testID?: string;
  style?: Record<string, number>;
  label?: string;
  disabled?: boolean;
  accessibilityLabel?: string;
  accessibilityActions?: { name: string; label: string }[];
  onAccessibilityAction?: (event: { nativeEvent: { actionName: string } }) => void;
  onPress?: () => void;
};

const state = vi.hoisted(() => ({
  household: "a",
  offline: false,
  lookup: true,
  isRead: true,
  items: [] as unknown[],
  suggestions: [] as unknown[],
  matches: [] as unknown[],
  modelOn: true,
  modelRead: true,
  canReadPhrases: false,
}));
/** What reaches the server through the query client: the icons and the catalogue's searches asked. */
const asked = vi.hoisted(() => ({ icons: vi.fn(), catalogue: vi.fn() }));
const apple = vi.hoisted(() => ({ fake: null as ReturnType<typeof fakeAppleModel> | null }));

vi.mock("@react-native-ai/apple", async () => {
  const { fakeAppleModel: fake } = await import("../../../../__tests__/mocks/apple-model");

  apple.fake = fake();

  return apple.fake.module;
});
vi.mock("@norish/shared-react/reader", async (original) => ({
  ...(await original<object>()),
  useDevicePreference: () => [state.modelOn, () => {}, state.modelRead],
  usePermissions: (select: (permissions: object) => unknown) =>
    select({ canReadPhrases: state.canReadPhrases }),
}));
const addPantryIngredient = vi.hoisted(() => vi.fn(async (..._: unknown[]) => "e1"));
const readBarcode = vi.hoisted(() => vi.fn());
const readPhrase = vi.hoisted(() => vi.fn(async (..._: unknown[]): Promise<string[]> => []));
/** What this device keeps between launches. */
const stored = vi.hoisted(() => new Map<string, string>());
const push = vi.hoisted(() => vi.fn());
const back = vi.hoisted(() => vi.fn());
const dismiss = vi.hoisted(() => vi.fn());
const closeSheet = vi.hoisted(() => vi.fn());
const lightImpact = vi.hoisted(() => vi.fn());
const openSettings = vi.hoisted(() => vi.fn());
const transition = vi.hoisted(() => ({
  end: null as (() => void) | null,
  focused: true,
  /** Whether the screen that asks its navigation is in front. */
  front: true,
}));
const setOptions = vi.hoisted(() => vi.fn());
/** The fake camera: its permission as Settings has it, and the props it was last drawn with. */
const camera = vi.hoisted(() => ({
  permission: { granted: true, canAskAgain: true } as { granted: boolean; canAskAgain: boolean },
  ask: vi.fn(),
  props: null as null | {
    active?: boolean;
    onBarcodeScanned?: (scan: BarcodeScanningResult) => void;
    onMountError?: (event: { message: string }) => void;
  },
}));
/** The app's foreground listeners, which `foreground()` calls as the app comes back. */
const appState = vi.hoisted(() => ({
  current: "active",
  listeners: new Set<(state: string) => void>(),
}));
// The phone's insets, and each View's style by its test id.
const insets = vi.hoisted(() => ({ bottom: 0 }));
const styles = vi.hoisted(() => new Map<string, Record<string, number>>());
const announce = vi.hoisted(() => vi.fn());
const announceOnce = vi.hoisted(() => vi.fn());
/** The fake recogniser: the locales it listens in (null: no mic), the permission, and the events of
 * the talk it is in, which the test speaks through. */
const speech = vi.hoisted(() => ({
  locale: null as string[] | null,
  languages: [] as Array<{ code: string; name: string }>,
  /** The answer iOS gives when asked, or a promise the test settles. */
  granted: true as boolean | Promise<boolean>,
  permission: true,
  events: null as null | {
    heard: (text: string, final: boolean, goesOn: boolean) => void;
    ended: (why: "done" | "turned-down" | "refused") => void;
  },
  /** Settles once the last recogniser session has ended. */
  ended: Promise.resolve(),
  listen: vi.fn(),
  stop: vi.fn(),
  abort: vi.fn(),
}));

vi.mock("react-native", async () => {
  const { createElement } = await import("react");

  // A View with accessibility actions draws each as a button, as VoiceOver offers them.
  const View = ({
    children,
    testID,
    style,
    accessibilityLabel,
    accessibilityActions,
    onAccessibilityAction,
  }: Props) => {
    if (testID && style) styles.set(testID, style);

    return createElement(
      "div",
      { "data-testid": testID, "aria-label": accessibilityLabel },
      children,
      accessibilityActions?.map(({ name, label }) =>
        createElement(
          "button",
          {
            key: name,
            type: "button",
            "data-action": name,
            onClick: () => onAccessibilityAction?.({ nativeEvent: { actionName: name } }),
          },
          label
        )
      )
    );
  };

  return {
    View,
    ScrollView: View,
    Text: ({ children }: Props) => createElement("span", null, children),
    ActivityIndicator: () => createElement("i", { "data-testid": "busy" }),
    StyleSheet: { absoluteFill: {} },
    I18nManager: { isRTL: false },
    AccessibilityInfo: {
      announceForAccessibilityWithOptions: announce,
      announceForAccessibility: announceOnce,
    },
    AppState: {
      get currentState() {
        return appState.current;
      },
      addEventListener: (_: string, listener: (state: string) => void) => {
        appState.listeners.add(listener);

        return { remove: () => appState.listeners.delete(listener) };
      },
    },
    Linking: { openSettings },
    Platform: { OS: "ios" },
    Pressable: ({ children, testID, accessibilityLabel, onPress }: Props) =>
      createElement(
        "button",
        {
          type: "button",
          "data-testid": testID,
          "aria-label": accessibilityLabel,
          onClick: onPress,
        },
        children
      ),
  };
});
// The iOS surface only: no static checks, and the permission hook holds what it last read.
vi.mock("expo-camera", async () => {
  const { useState } = await import("react");

  return {
    CameraView: (props: NonNullable<typeof camera.props>) => {
      camera.props = props;

      return <div data-active={String(props.active)} data-testid="camera" />;
    },
    useCameraPermissions: () => {
      const [status, setStatus] = useState(camera.permission);

      return [status, camera.ask, async () => setStatus(camera.permission)];
    },
  };
});
vi.mock("expo-web-browser", () => ({ openBrowserAsync: () => {} }));
vi.mock("@/lib/speech", () => ({
  speechLocales: async (locale: string) =>
    locale === "en" ? speech.locale : [`${locale}-${locale.toUpperCase()}`],
  speechLanguages: async () => speech.languages,
  askToListen: () => Promise.resolve(speech.granted),
  mayListen: async () => speech.permission,
  speechEnded: () => speech.ended,
  listen: (locales: readonly string[], events: NonNullable<typeof speech.events>) => {
    speech.listen(locales);
    speech.events = events;

    return {
      stop: speech.stop,
      abort: () => {
        speech.events = null;
        speech.abort();
      },
    };
  },
}));
vi.mock("@/lib/storage/mmkv", () => ({
  storage: {
    getString: (key: string) => stored.get(key),
    set: (key: string, value: string) => stored.set(key, value),
  },
}));
vi.mock("@/lib/after-sheet", () => ({ closeSheet }));
vi.mock("@/lib/tab-bar-visibility", () => ({ useHideTabBar: () => {} }));
vi.mock("@/components/glass", () => ({
  GlassSurface: () => null,
  GlassCloseButton: ({ testID, onPress }: Props) => (
    <button data-testid={testID} type="button" onClick={onPress} />
  ),
  GlassIconButton: ({ testID, label, onPress }: Props) => (
    <button aria-label={label} data-testid={testID} type="button" onClick={onPress} />
  ),
}));
vi.mock("@/components/pill-button", () => ({
  PillButton: ({ label, testID, disabled, onPress }: Props) => (
    <button data-testid={testID} disabled={disabled} type="button" onClick={onPress}>
      {label}
    </button>
  ),
}));
vi.mock("@norish/shared-react/offline/react", () => ({
  useConnectivity: () => ({ isOffline: state.offline }),
}));
vi.mock("react-native-reanimated", () => import("../../../../__tests__/mocks/reanimated"));
vi.mock("@/lib/motion/layout", () => ({ SPRING_FADE_IN: {}, SPRING_FADE_OUT: {} }));
vi.mock("@/lib/haptics", () => ({ successNotification: () => {}, lightImpact }));
vi.mock("expo-router", () => {
  const navigation = {
    setOptions,
    isFocused: () => transition.front,
    addListener: (_: string, listener: () => void) => {
      transition.end = listener;

      return () => {
        transition.end = null;
      };
    },
  };

  const router = { push, back, dismiss };

  return {
    useRouter: () => router,
    useNavigation: () => navigation,
    useIsFocused: () => transition.focused,
  };
});
vi.mock("../hooks/use-after-keyboard", () => ({
  useAfterKeyboard: () => (run: () => void) => run(),
}));
vi.mock("@/hooks/use-focus-on-mount", () => ({ useFocusOnMount: () => ({ current: null }) }));
vi.mock("@/hooks/use-large-text", () => ({ useLargeText: () => false }));
vi.mock("@/hooks/use-token-color", () => ({ useTokenColor: () => "#000" }));
vi.mock("@/hooks/use-accent-text-color", () => ({ useAccentTextColor: () => "#000" }));
vi.mock("@/components/on-sheet", () => ({
  useOnSheet: () => true,
  OnSheet: ({ children }: Props) => children,
}));
vi.mock("@/components/icon", () => ({ Ionicons: () => null }));
vi.mock("@/components/slice-row", () => ({ SliceHairline: () => null }));
vi.mock("@/components/ingredient-icon", () => ({
  IngredientIcon: () => null,
  IngredientIconSlots: ({ children }: Props) => children,
}));
vi.mock("@/components/icon-button", () => ({
  iconCircle: () => "",
  IconButton: ({ label, testID, disabled, onPress }: Props & { label: string }) => (
    <button
      aria-label={label}
      data-testid={testID}
      disabled={disabled}
      type="button"
      onClick={onPress}
    />
  ),
}));
// The row's long-press menu: its button opens the row, each item is a button of its own.
vi.mock("@/components/native-menu", () => ({
  NativeMenu: ({
    children,
    items,
    testID,
    label,
    onPress,
  }: Props & { items: { key: string; label: string; onPress: () => void }[] }) => (
    <div>
      <button aria-label={label} data-testid={testID} type="button" onClick={onPress}>
        {children}
      </button>
      {items.map((item) => (
        <button key={item.key} data-menu={item.key} type="button" onClick={item.onPress}>
          {item.label}
        </button>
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
    confirm,
    onClose,
  }: Props & {
    confirm: { label: string; onPress: () => void; disabled: boolean };
    onClose?: () => void;
  }) => (
    <div>
      <button data-testid="close" type="button" onClick={onClose ?? back} />
      <button data-testid="add" disabled={confirm.disabled} type="button" onClick={confirm.onPress}>
        {confirm.label}
      </button>
      {children}
    </div>
  ),
  SheetScrollView: ({ children }: Props) => <div>{children}</div>,
  FitSheet: ({
    children,
    title,
    confirm,
  }: Props & { title: string; confirm: { onPress?: () => void; disabled: boolean } }) => (
    <section aria-label={title} data-testid="entry">
      <button
        data-testid="done"
        disabled={confirm.disabled}
        type="button"
        onClick={confirm.onPress}
      >
        Done
      </button>
      {children}
    </section>
  ),
}));
vi.mock("@/components/sheet-search-field", () => ({
  SheetSearchField: ({
    value,
    testID,
    onChange,
  }: {
    value: string;
    testID: string;
    onChange?: (v: string) => void;
  }) => (
    <input
      data-testid={testID === "pantry-add-field" ? "field" : testID}
      disabled={!onChange}
      value={value}
      onChange={(event) => onChange?.(event.target.value)}
    />
  ),
}));
vi.mock("../components/stock-fields", () => ({ StockFields: () => <div>stock-fields</div> }));
// Only what the Add sheet draws of the Pantry's own rows: ShowMore and the skeleton.
vi.mock("heroui-native", () => ({ Skeleton: () => null, useThemeColor: () => ["#000"] }));
vi.mock("@/components/empty-card", () => ({ EmptyCard: () => null }));
vi.mock("@/components/fold-columns", () => ({ FoldColumns: () => null }));
vi.mock("@/lib/window-layout", () => ({
  useWindowLayout: () => ({ unfolded: false, height: 800, sideBar: 0, sideBarClose: null }),
  useWindowInsets: () => ({ top: 0, bottom: insets.bottom, left: 0, right: 0 }),
  FullScreenWindow: ({ children }: Props) => children,
}));
vi.mock("../components/groceries-states", () => ({ SkeletonCard: () => <div>searching</div> }));
vi.mock("../components/pantry-card", () => ({ PantryCard: () => null }));
vi.mock("react-intl", () => ({
  FormattedMessage: ({ id }: { id: string }) => id,
  useIntl: () => ({
    locale: "en",
    formatMessage: ({ id }: { id: string }, values?: Record<string, unknown>) =>
      values ? `${id} ${Object.values(values).join(" ")}` : id,
  }),
}));
vi.mock("@norish/shared-react/recipes", () => ({
  useUnitFormatter: () => ({
    formatSpacedAmountUnit: (amount: number | null, unit: string | null) =>
      [amount, unit].filter((part) => part !== null).join(" "),
    formatAmountUnit: (amount: number, unit: string | null) => `${amount}${unit ?? ""}`,
  }),
}));
vi.mock("../../../../../../packages/shared-react/src/ingredients/use-pantry-catalogue", () => ({
  usePantryCatalogue: (typed: string) => {
    if (typed !== "") asked.catalogue(typed);

    return { matches: typed === "" ? [] : state.matches, loading: false };
  },
}));
vi.mock("@norish/shared-react/ingredients", async () => ({
  useIngredientIcons: (ids: readonly (string | null)[]) => asked.icons(ids),
  // @boundaries-ignore the barrel is mocked here, so the real offers come by path
  ...(await import("../../../../../../packages/shared-react/src/ingredients/pantry-offers")),
  // @boundaries-ignore as above
  ...(await import("../../../../../../packages/shared-react/src/ingredients/use-pantry-offers")),
}));
// The real hooks by path, with what reaches the server or the household stubbed.
// The app's config and the hooks' own "../config" are one module.
vi.mock("../../../../../../packages/shared-react/src/config", async () => {
  const { BASE_SPELLING_RULES } = await import("@norish/shared/lib/spelling-keys");

  return {
    useSpellingRules: () => BASE_SPELLING_RULES,
    useUnitsQuery: () => ({ units: {} }),
    useRecurrenceConfigQuery: () => ({}),
    useBarcodeLookupQuery: () => state.lookup,
  };
});
vi.mock("../../../../../../packages/shared-react/src/reader/use-today", () => ({
  useToday: () => "2026-12-15",
}));
vi.mock("../../../../../../packages/shared-react/src/reader/use-household", () => ({
  useHousehold: () => ({ household: { id: state.household } }),
}));
vi.mock("../../../../../../packages/shared-react/src/trpc", () => ({
  useTRPCClient: () => ({
    pantry: { readBarcode: { query: readBarcode } },
    speech: { readPhrase: { mutate: readPhrase } },
  }),
}));
vi.mock("../../../../../../packages/shared-react/src/groceries/use-pantry-mutations", () => ({
  usePantryMutations: () => ({ addPantryIngredient }),
}));
// The household read as the real household rule reads it.
vi.mock("@tanstack/react-query", async (original) => ({
  ...(await original<object>()),
  useQueryClient: () => ({ getQueryData: () => ({ household: { id: state.household } }) }),
}));
// The Add screen's hook reads them by path.
vi.mock("../../../../../../packages/shared-react/src/groceries/use-pantry-suggestions", () => ({
  usePantrySuggestions: () => ({ suggestions: state.suggestions }),
}));
vi.mock("@norish/shared-react/groceries", async () => ({
  // @boundaries-ignore the barrel is mocked here, so the real hooks come by path
  ...(await import("../../../../../../packages/shared-react/src/groceries/use-pantry-add-screen")),
  // @boundaries-ignore as above
  ...(await import("../../../../../../packages/shared-react/src/groceries/use-pantry-stock-text")),
  // @boundaries-ignore as above
  ...(await import("../../../../../../packages/shared-react/src/groceries/use-pantry-field")),
  // @boundaries-ignore as above
  ...(await import("../../../../../../packages/shared-react/src/groceries/use-pantry-to-add")),
  // @boundaries-ignore as above
  ...(await import("../../../../../../packages/shared-react/src/groceries/use-food-choice")),
  // @boundaries-ignore as above
  ...(await import("../../../../../../packages/shared-react/src/groceries/use-row-step")),
  // @boundaries-ignore as above
  ...(await import("../../../../../../packages/shared-react/src/groceries/spoken-phrases")),
  // @boundaries-ignore as above
  ...(await import("../../../../../../packages/shared-react/src/groceries/use-talk")),
  // @boundaries-ignore as above
  ...(await import("../../../../../../packages/shared-react/src/groceries/talk-view")),
  // @boundaries-ignore as above
  ...(await import("../../../../../../packages/shared-react/src/groceries/use-spoken-choice")),
  usePantryQuery: () => ({ items: state.items, isRead: state.isRead }),
}));

const { PantryAddScreen } = await import("../screens/pantry-add-screen");
const { PantryScanScreen } = await import("../screens/pantry-scan-screen");
const { PantryEntryScreen } = await import("../screens/pantry-entry-screen");

const suggestion = (name: string) => ({
  ingredientId: `i-${name}`,
  name,
  localeNames: {},
  recipeCount: 2,
});
const kept = {
  id: "p1",
  userId: "u",
  ingredientId: "i-egg",
  name: "eggs",
  amount: 6,
  unit: null,
  expiryDate: null,
  runOut: false,
  version: 1,
  ancestorIds: [],
  localeNames: {},
};
const tile = (name: string) =>
  screen.getByRole("button", { name: new RegExp(`addFoodWith ${name}`) });
const plus = (name: string) =>
  screen.getByRole("button", { name: `groceries.pantry.addFood ${name}` });
const type = (text: string) =>
  fireEvent.change(screen.getByTestId("field"), { target: { value: text } });
const tileNames = () =>
  screen
    .queryAllByRole("button", { name: /addFoodWith/ })
    .map((button) => /addFoodWith ([^,]*)/.exec(button.getAttribute("aria-label")!)![1]);

describe("Add to pantry", () => {
  beforeEach(() => {
    Object.assign(state, {
      household: "a",
      offline: false,
      lookup: true,
      isRead: true,
      items: [],
      suggestions: ["garlic", "a", "b", "c", "d", "e", "f"].map(suggestion),
      matches: [],
    });
    pantryAddStart.take();
    pantryEntry.take();
    vi.clearAllMocks();
  });

  it("offers nothing, and takes no typing, until the Pantry is read", () => {
    state.isRead = false;
    render(<PantryAddScreen />);

    expect(tileNames()).toEqual([]);
    expect(screen.queryByText("groceries.pantry.fromYourRecipes")).toBeNull();
    expect(screen.getByTestId("field")).toHaveProperty("disabled", true);
  });

  it("shows the first six suggestions; Show more the rest, which typing folds back", () => {
    render(<PantryAddScreen />);
    expect(tileNames()).toEqual(["garlic", "a", "b", "c", "d", "e"]);

    fireEvent.click(screen.getByTestId("pantry-show-more"));
    expect(tileNames()).toHaveLength(7);
    expect(screen.queryByTestId("pantry-show-more")).toBeNull();

    type("x");
    type("");
    expect(tileNames()).toHaveLength(6);
    expect(screen.queryByTestId("pantry-show-more")).not.toBeNull();
  });

  it("puts kept foods of a typed name before the catalogue's matches", () => {
    Object.assign(state, {
      items: [kept],
      matches: [{ id: "i-egg-white", name: "egg white", localeNames: {} }],
    });
    render(<PantryAddScreen />);
    type("egg");

    // "egg" is the eggs kept, as the to-add list counts it, so it has no tile of its own.
    expect(tileNames()).toEqual(["eggs", "egg white"]);
    expect(tile("eggs").getAttribute("aria-label")).toContain("6");
    expect(tile("egg white").getAttribute("aria-label")).toContain("fromCatalogue");
  });

  it("ends the tiles with a food nothing matches, whose + and step take the text's amount", async () => {
    render(<PantryAddScreen />);
    type("2 zorbleberry");

    expect(tileNames()).toEqual(["zorbleberry"]);
    expect(screen.getByTestId("pantry-typed")).toBeTruthy();
    expect(tile("zorbleberry").getAttribute("aria-label")).toContain("asTyped");
    fireEvent.click(tile("zorbleberry"));
    expect(pantryEntry.take()).toMatchObject({
      step: { food: "zorbleberry", initial: { amount: 2 }, typed: true },
    });

    fireEvent.click(plus("zorbleberry"));
    expect(screen.getAllByTestId("pantry-to-add-row")).toHaveLength(1);
    await act(async () => fireEvent.click(screen.getByTestId("add")));
    expect(addPantryIngredient).toHaveBeenCalledOnce();
    expect(addPantryIngredient.mock.calls[0]![0]).toBe("zorbleberry");
    expect(addPantryIngredient.mock.calls[0]![2]).toMatchObject({ amount: 2 });
  });

  it("offers no typed tile for a list of foods, which Add still takes", async () => {
    render(<PantryAddScreen />);
    type("zorbleberry, quux");

    expect(screen.queryByTestId("pantry-typed")).toBeNull();
    await act(async () => fireEvent.click(screen.getByTestId("add")));
    expect(addPantryIngredient).toHaveBeenCalledOnce();
  });

  it("puts a tile's food on the list from its +; the check takes it off again", () => {
    render(<PantryAddScreen />);
    fireEvent.click(plus("garlic"));

    expect(screen.getByTestId("pantry-to-add-row")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "groceries.pantry.dontAdd garlic" }));
    expect(screen.queryByTestId("pantry-to-add-row")).toBeNull();
  });

  it("words a list row's label and chip, and removes it by long press or VoiceOver", () => {
    render(<PantryAddScreen />);
    fireEvent.click(plus("garlic"));
    fireEvent.click(plus("a"));
    const [garlic, a] = screen.getAllByTestId("pantry-to-add-row");

    expect(garlic!.getAttribute("aria-label")).toBe("groceries.pantry.editEntry garlic");
    expect(within(garlic!).getByText("groceries.pantry.date")).toBeTruthy();

    fireEvent.click(
      within(garlic!).getByText("common.actions.remove", { selector: "[data-menu]" })
    );
    expect(screen.getAllByTestId("pantry-to-add-row")).toEqual([a]);
    fireEvent.click(within(a!).getByText("common.actions.remove", { selector: "[data-action]" }));
    expect(screen.queryByTestId("pantry-to-add-row")).toBeNull();
  });

  it("has no Add multiple switch: it is the scanner's", () => {
    render(<PantryAddScreen />);

    expect(screen.queryByTestId("pantry-scan-multiple")).toBeNull();
    expect(screen.queryByText("groceries.panel.addMultiple")).toBeNull();
  });

  it("opens the entry step over the sheet from a tap on a tile, once for two taps", () => {
    render(<PantryAddScreen />);
    fireEvent.click(tile("garlic"));
    fireEvent.click(tile("a"));

    expect(push).toHaveBeenCalledTimes(1);
    expect(push).toHaveBeenCalledWith("/groceries/pantry-entry");
    expect(pantryEntry.take()).toMatchObject({
      step: { food: { ingredientId: "i-garlic" } },
      detail: "groceries.pantry.fromYourRecipes",
    });
  });

  it("shows Add greyed with nothing to add, and closes once the list is added", async () => {
    render(<PantryAddScreen />);
    expect(screen.getByTestId("add")).toHaveProperty("disabled", true);

    fireEvent.click(plus("garlic"));
    await act(async () => fireEvent.click(screen.getByTestId("add")));

    expect(addPantryIngredient).toHaveBeenCalledTimes(1);
    expect(back).toHaveBeenCalledTimes(1);
  });

  it("opens with a food from the Pantry's grid on its list", () => {
    pantryAddStart.request({
      food: { ingredientId: "i-garlic", name: "garlic" },
      step: false,
      household: "a",
    });
    render(<PantryAddScreen />);

    expect(screen.getAllByTestId("pantry-to-add-row")).toHaveLength(1);
    expect(transition.end).toBeNull();
  });

  it("opens a food's step from the Pantry's grid once the sheet is up, not before", () => {
    pantryAddStart.request({
      food: { ingredientId: "i-garlic", name: "garlic" },
      step: true,
      household: "a",
    });
    render(<PantryAddScreen />);

    expect(screen.queryByTestId("pantry-to-add-row")).toBeNull();
    expect(push).not.toHaveBeenCalled();
    act(() => transition.end?.());
    expect(push).toHaveBeenCalledWith("/groceries/pantry-entry");
  });

  it.each([false, true])(
    "drops a food from the Pantry's grid asked in another household, step: %s",
    (step) => {
      pantryAddStart.request({
        food: { ingredientId: "i-garlic", name: "garlic" },
        step,
        household: "a",
      });
      state.household = "b";
      render(<PantryAddScreen />);
      act(() => transition.end?.());

      expect(screen.queryByTestId("pantry-to-add-row")).toBeNull();
      expect(push).not.toHaveBeenCalled();
    }
  );

  it("opens a food's step from the Pantry's grid in the household it was asked in", () => {
    pantryAddStart.request({
      food: { ingredientId: "i-garlic", name: "garlic" },
      step: true,
      household: "a",
    });
    render(<PantryAddScreen />);
    state.household = "b";
    act(() => transition.end?.());

    expect(pantryEntry.take()).toMatchObject({ step: { household: "a" } });
  });

  it("drops a step its sheet never took once the Add sheet goes away", () => {
    const { unmount } = render(<PantryAddScreen />);

    fireEvent.click(tile("garlic"));
    unmount();
    expect(pantryEntry.take()).toBeNull();
  });

  it("empties a typed text with the list on a household switch", () => {
    const view = render(<PantryAddScreen />);

    type("milk");
    state.household = "b";
    view.rerender(<PantryAddScreen />);
    expect(screen.getByTestId("field")).toHaveProperty("value", "");
  });

  it("opens no step for a row of the household just left", () => {
    const view = render(<Stack />);

    fireEvent.click(plus("garlic"));
    const [row] = usePantryAddSheet.getState().rows;

    state.household = "b";
    view.rerender(<Stack />);
    act(() => void usePantryAddSheet.getState().actions?.openRow(row!));
    expect(push).not.toHaveBeenCalled();
    expect(pantryEntry.take()).toBeNull();
  });

  it("closes a food's step on a household switch, and its food goes", () => {
    const view = render(<Stack />);

    fireEvent.click(tile("garlic"));
    view.rerender(<Stack entry />);
    expect(screen.getByTestId("entry").getAttribute("aria-label")).toBe("garlic");

    state.household = "b";
    view.rerender(<Stack entry />);
    expect(closeSheet).toHaveBeenCalled();
    expect(screen.queryByTestId("entry")).toBeNull();
  });

  it("adds a typed text only to the household it was typed in", async () => {
    render(<PantryAddScreen />);

    type("milk");
    state.household = "b";
    await act(async () => fireEvent.click(screen.getByTestId("add")));
    expect(addPantryIngredient).not.toHaveBeenCalled();
  });
});

const MILK = "8718907412308";
const BUTTER = "5410188031300";
const milk = { ingredientId: "i-milk", name: "milk" };
const answer = (food: unknown, amount: number | null = null, unit: string | null = null) =>
  readBarcode.mockResolvedValueOnce({ food, amount, unit });
/** A code as expo-camera hands it on iOS, here without geometry: empty corners, a zero box. */
const read = (code: string) =>
  act(() =>
    camera.props?.onBarcodeScanned?.({
      type: "ean13",
      data: code,
      cornerPoints: [],
      bounds: { origin: { x: 0, y: 0 }, size: { width: 0, height: 0 } },
    })
  );
const settle = () => act(async () => {});
const foreground = () =>
  act(async () => appState.listeners.forEach((listener) => listener("active")));

/** The Add sheet's stack: the sheet, and the scanner and entry step presented over it. */
function Stack({ scanner = false, entry = false }: { scanner?: boolean; entry?: boolean }) {
  return (
    <>
      <PantryAddScreen />
      {scanner ? <PantryScanScreen /> : null}
      {entry ? <PantryEntryScreen /> : null}
    </>
  );
}

/** The sheet, then its scanner once the sheet is up, as the scan button pushes it. */
async function openScanner({ another = false } = {}) {
  const view = render(<Stack />);

  view.rerender(<Stack scanner />);
  await settle();
  if (another) fireEvent.click(screen.getByTestId("pantry-scan-multiple"));

  return view;
}

const inScanner = () => within(screen.getByTestId("pantry-scanner"));

describe("scanning on iPhone", () => {
  beforeEach(() => {
    Object.assign(state, {
      household: "a",
      offline: false,
      lookup: true,
      isRead: true,
      items: [],
      suggestions: [suggestion("garlic")],
      matches: [],
    });
    Object.assign(camera, {
      permission: { granted: true, canAskAgain: true },
      props: null,
    });
    Object.assign(transition, { focused: true, front: true });
    appState.current = "active";
    pantryEntry.take();
    vi.clearAllMocks();
    readBarcode.mockReset();
  });

  it("one pack: the scan stops the camera and opens its step; Done lists it and the scanner goes", async () => {
    answer(milk, 1, "l");
    const view = await openScanner();

    read(MILK);
    expect(lightImpact).toHaveBeenCalledOnce();
    expect(push).toHaveBeenCalledWith("/groceries/pantry-entry");
    expect(camera.props?.active).toBe(false);
    read(MILK);
    expect(push).toHaveBeenCalledOnce();

    transition.focused = false;
    view.rerender(<Stack scanner entry />);
    expect(screen.getByTestId("entry").getAttribute("aria-label")).toBe(
      "groceries.pantry.lookingUp"
    );
    expect(screen.getByTestId("done")).toHaveProperty("disabled", true);

    await settle();
    expect(screen.getByTestId("entry").getAttribute("aria-label")).toBe("milk");
    expect(screen.getByText("groceries.pantry.scannedPack 1l")).toBeTruthy();
    expect(
      within(screen.getByTestId("entry")).getByText("groceries.pantry.productData")
    ).toBeTruthy();
    fireEvent.click(screen.getByTestId("done"));
    expect(closeSheet).toHaveBeenCalledOnce();
    expect(back).not.toHaveBeenCalled();

    transition.focused = true;
    view.rerender(<Stack scanner />);
    expect(back).toHaveBeenCalledOnce();
    view.rerender(<Stack />);
    expect(screen.getAllByTestId("pantry-to-add-row")).toHaveLength(1);
    expect(usePantryAddSheet.getState().held).toBeNull();
  });

  it("drops a held scan whose step is closed without Done", async () => {
    answer(milk, 1, "l");
    const view = await openScanner();

    read(MILK);
    transition.focused = false;
    view.rerender(<Stack scanner entry />);
    await settle();
    transition.focused = true;
    view.rerender(<Stack scanner />);
    expect(back).toHaveBeenCalledOnce();
    view.rerender(<Stack />);

    expect(usePantryAddSheet.getState().held).toBeNull();
    expect(screen.queryByTestId("pantry-to-add-row")).toBeNull();
  });

  it("continuous: each pack is a row under the viewfinder; the same pack in view counts once", async () => {
    answer(milk, 1, "l");
    answer(null);
    await openScanner({ another: true });

    read(MILK);
    read(MILK);
    read(BUTTER);
    await settle();

    expect(lightImpact).toHaveBeenCalledTimes(2);
    expect(back).not.toHaveBeenCalled();
    expect(inScanner().getAllByTestId("pantry-to-add-row")).toHaveLength(2);
    expect(inScanner().getByText("groceries.pantry.packs 2")).toBeTruthy();
    expect(inScanner().getByText("groceries.pantry.whichFood")).toBeTruthy();
    // The sheet under the scanner shows the same list.
    expect(screen.getAllByTestId("pantry-to-add-row")).toHaveLength(4);
  });

  it("asks which food a code is: Choose opens its step, and the typed food is taught on Save", async () => {
    answer(null);
    const view = await openScanner({ another: true });

    read(BUTTER);
    await settle();
    fireEvent.click(inScanner().getByTestId("pantry-to-add-choose"));
    view.rerender(<Stack entry scanner />);

    expect(screen.getByTestId("entry").getAttribute("aria-label")).toBe(
      "groceries.pantry.whichFood"
    );
    expect(screen.getByText("groceries.pantry.barcodeTeaches 5 410188 031300")).toBeTruthy();
    expect(screen.getByTestId("done")).toHaveProperty("disabled", true);
    fireEvent.change(screen.getByTestId("pantry-scan-food"), { target: { value: "butter" } });
    fireEvent.click(screen.getByTestId("done"));
    view.rerender(<Stack scanner />);
    await act(async () => fireEvent.click(screen.getByTestId("pantry-scan-save")));

    expect(addPantryIngredient).toHaveBeenCalledOnce();
    expect(JSON.stringify(addPantryIngredient.mock.calls[0])).toContain(BUTTER);
    expect(JSON.stringify(addPantryIngredient.mock.calls[0])).toContain("butter");
    expect(dismiss).toHaveBeenCalledWith(2);
  });

  it("Change on a scanned food's step asks for the food again and keeps its code", async () => {
    answer(milk, 1, "l");
    const view = await openScanner({ another: true });

    read(MILK);
    await settle();
    fireEvent.click(inScanner().getByText("milk"));
    view.rerender(<Stack entry scanner />);
    expect(screen.getByTestId("entry").getAttribute("aria-label")).toBe("milk");

    fireEvent.click(screen.getByTestId("pantry-scan-change"));
    expect(screen.getByTestId("entry").getAttribute("aria-label")).toBe(
      "groceries.pantry.whichFood"
    );
    expect(screen.getByTestId("done")).toHaveProperty("disabled", true);
    fireEvent.change(screen.getByTestId("pantry-scan-food"), { target: { value: "oat milk" } });
    fireEvent.click(screen.getByTestId("done"));
    view.rerender(<Stack scanner />);
    await act(async () => fireEvent.click(screen.getByTestId("pantry-scan-save")));

    expect(JSON.stringify(addPantryIngredient.mock.calls[0])).toContain("oat milk");
    expect(JSON.stringify(addPantryIngredient.mock.calls[0])).toContain(MILK);
  });

  it("offline: the scan button is greyed with its reason, and the camera stops", async () => {
    state.offline = true;
    await openScanner();

    expect(screen.getByTestId("pantry-scan")).toHaveProperty("disabled", true);
    expect(screen.getAllByTestId("pantry-scan-offline")).toHaveLength(2);
    expect(inScanner().getByTestId("camera").dataset.active).toBe("false");
    expect(inScanner().getByTestId("pantry-scan-offline")).toBeTruthy();
  });

  it("asks for the camera as the scanner opens", async () => {
    camera.permission = { granted: false, canAskAgain: true };
    await openScanner();

    expect(camera.ask).toHaveBeenCalled();
    expect(screen.queryByTestId("camera")).toBeNull();
  });

  it("refused: one line and a button to Settings", async () => {
    camera.permission = { granted: false, canAskAgain: false };
    await openScanner();

    expect(screen.getByText("groceries.pantry.cameraOff")).toBeTruthy();
    fireEvent.click(screen.getByTestId("pantry-camera-settings"));
    expect(openSettings).toHaveBeenCalledOnce();
    expect(camera.ask).not.toHaveBeenCalled();
  });

  it("ends the camera above the panel, above the home indicator too", async () => {
    insets.bottom = 34;
    try {
      await openScanner();
      const viewfinder = styles.get("pantry-viewfinder")!;
      const panel = styles.get("pantry-scan-panel")!;

      expect(viewfinder.top! + viewfinder.height!).toBe(800 - panel.bottom! - panel.height! - 8);
      expect(screen.getByTestId("pantry-viewfinder").contains(screen.getByTestId("camera"))).toBe(
        true
      );
    } finally {
      insets.bottom = 0;
    }
  });

  it("a camera that can't start says so, with the list still there, and tries again on coming back", async () => {
    await openScanner();
    act(() => camera.props?.onMountError?.({ message: "Camera could not be started" }));

    expect(screen.getByText("groceries.pantry.cameraUnavailable")).toBeTruthy();
    expect(screen.queryByTestId("camera")).toBeNull();
    expect(screen.queryByTestId("pantry-camera-settings")).toBeNull();
    expect(screen.getByTestId("pantry-scan-panel")).toBeTruthy();
    await foreground();
    expect(screen.getByTestId("camera")).toBeTruthy();
  });

  it("reads the permission again on coming back, as Settings may have allowed it", async () => {
    camera.permission = { granted: false, canAskAgain: false };
    await openScanner();
    expect(screen.getByText("groceries.pantry.cameraOff")).toBeTruthy();

    camera.permission = { granted: true, canAskAgain: true };
    await foreground();
    expect(screen.getByTestId("camera")).toBeTruthy();
  });

  it("stops scanning as a row's step opens, and starts again once the scanner is back in front", async () => {
    const view = await openScanner({ another: true });

    fireEvent.click(plus("garlic"));
    fireEvent.click(
      within(inScanner().getByTestId("pantry-to-add-row")).getAllByRole("button")[0]!
    );
    expect(push).toHaveBeenCalledWith("/groceries/pantry-entry");
    expect(camera.props?.active).toBe(false);
    read(MILK);
    expect(readBarcode).not.toHaveBeenCalled();

    transition.focused = false;
    view.rerender(<Stack scanner entry />);
    transition.focused = true;
    view.rerender(<Stack scanner />);
    expect(camera.props?.active).toBe(true);
    answer(milk, 1, "l");
    read(MILK);
    expect(readBarcode).toHaveBeenCalledOnce();
  });

  it("scans on where a row's step doesn't open, and a request whose route never came blocks nothing", async () => {
    const now = vi.spyOn(Date, "now").mockReturnValue(1_000_000);

    await openScanner({ another: true });
    fireEvent.click(plus("garlic"));
    // Another step's request still waits for its route.
    expect(pantryEntry.request({ scan: "elsewhere" })).toBe(true);
    const row = () =>
      within(inScanner().getByTestId("pantry-to-add-row")).getAllByRole("button")[0]!;

    fireEvent.click(row());
    expect(push).not.toHaveBeenCalled();
    expect(camera.props?.active).toBe(true);

    // A second later that route never came, and the row's step opens.
    now.mockReturnValue(1_001_000);
    fireEvent.click(row());
    expect(push).toHaveBeenCalledWith("/groceries/pantry-entry");
    expect(camera.props?.active).toBe(false);
    expect(pantryEntry.take()).toMatchObject({ step: { food: { ingredientId: "i-garlic" } } });
    now.mockRestore();
  });

  it("acts on nothing once the sheet has gone, also through actions kept from before", async () => {
    const view = await openScanner({ another: true });

    fireEvent.click(plus("garlic"));
    const { actions, rows } = usePantryAddSheet.getState();

    view.unmount();
    act(() => {
      actions?.scanned([MILK], true);
      actions?.openRow(rows[0]!);
      actions?.save(() => {});
    });
    expect(readBarcode).not.toHaveBeenCalled();
    expect(push).not.toHaveBeenCalled();
    expect(addPantryIngredient).not.toHaveBeenCalled();
  });

  it("scans on where a held scan's step doesn't open, dropping the scan", async () => {
    const now = vi.spyOn(Date, "now").mockReturnValue(1_000_000);

    answer(milk, 1, "l");
    await openScanner();
    expect(pantryEntry.request({ scan: "elsewhere" })).toBe(true);
    read(MILK);
    expect(push).not.toHaveBeenCalled();
    expect(camera.props?.active).toBe(true);
    expect(usePantryAddSheet.getState().held).toBeNull();

    now.mockReturnValue(1_001_000);
    answer(milk, 1, "l");
    read(BUTTER);
    expect(push).toHaveBeenCalledWith("/groceries/pantry-entry");
    expect(camera.props?.active).toBe(false);
    now.mockRestore();
  });

  it("starts the camera only once the last listening session has ended", async () => {
    let ended = () => {};

    speech.ended = new Promise((resolve) => (ended = resolve));
    await openScanner();
    expect(camera.props?.active).toBe(false);
    await act(async () => ended());
    expect(camera.props?.active).toBe(true);
    speech.ended = Promise.resolve();
  });

  it("takes no code read as the app leaves the front", async () => {
    await openScanner({ another: true });

    answer(milk, 1, "l");
    appState.current = "inactive";
    read(MILK);
    expect(readBarcode).not.toHaveBeenCalled();
    expect(lightImpact).not.toHaveBeenCalled();
  });

  it("keeps the camera through a session iOS resets and restarts", async () => {
    await openScanner();
    act(() => camera.props?.onMountError?.({ message: "Camera session was reset" }));

    expect(screen.getByTestId("camera")).toBeTruthy();
    expect(screen.queryByText("groceries.pantry.cameraUnavailable")).toBeNull();
  });

  it("takes no code once the scanner closes", async () => {
    await openScanner({ another: true });

    fireEvent.click(screen.getByTestId("pantry-scan-close"));
    read(MILK);
    expect(screen.queryByTestId("pantry-to-add-row")).toBeNull();
  });

  it("takes no code once a Save closes the scanner", async () => {
    await openScanner();
    fireEvent.click(plus("garlic"));
    await act(async () => fireEvent.click(screen.getByTestId("pantry-scan-save")));
    expect(dismiss).toHaveBeenCalledWith(2);

    read(MILK);
    expect(push).not.toHaveBeenCalled();
  });

  it("queues each scan's result after the last, so none cuts another off", async () => {
    answer(milk, 1, "l");
    answer(null);
    await openScanner({ another: true });

    read(MILK);
    read(BUTTER);
    await settle();
    expect(announce.mock.calls).toEqual([
      ["milk", { queue: true }],
      ["groceries.pantry.whichFood", { queue: true }],
    ]);
  });

  it("shows the list under a typed text, so a scan's Done is seen", async () => {
    answer(milk, 1, "l");
    await openScanner({ another: true });
    read(MILK);
    await settle();
    type("butter");

    expect(screen.getAllByTestId("pantry-to-add-row")).toHaveLength(2);
  });

  it("Save leaves rows not ready and stays open; with every row saved it closes, Add multiple on", async () => {
    readBarcode.mockReturnValueOnce(new Promise(() => {}));
    await openScanner({ another: true });
    read(MILK);
    fireEvent.click(plus("garlic"));
    await act(async () => fireEvent.click(screen.getByTestId("pantry-scan-save")));

    expect(addPantryIngredient).toHaveBeenCalledOnce();
    expect(dismiss).not.toHaveBeenCalled();
    expect(inScanner().getByText("groceries.pantry.lookingUp")).toBeTruthy();

    inScanner()
      .getAllByText("common.actions.remove", { selector: "[data-menu]" })
      .forEach((remove) => fireEvent.click(remove));
    fireEvent.click(plus("garlic"));
    await act(async () => fireEvent.click(screen.getByTestId("pantry-scan-save")));
    expect(dismiss).toHaveBeenCalledWith(2);
  });

  it("stops the camera while the entry step is over it", async () => {
    const view = await openScanner();

    expect(screen.getByTestId("camera").dataset.active).toBe("true");
    transition.focused = false;
    view.rerender(<Stack entry scanner />);
    expect(screen.getByTestId("camera").dataset.active).toBe("false");
  });

  it("leaves nothing of the last household: its rows go, and their step closes", async () => {
    answer(milk, 1, "l");
    const view = await openScanner({ another: true });

    read(MILK);
    await settle();
    fireEvent.click(inScanner().getByText("milk"));
    view.rerender(<Stack entry scanner />);
    state.household = "b";
    view.rerender(<Stack entry scanner />);

    expect(inScanner().queryByTestId("pantry-to-add-row")).toBeNull();
    expect(closeSheet).toHaveBeenCalled();
  });
});

/** The words of the talk so far; `final` where the phrase ends at a pause. */
const hear = (text: string, final = false) => act(() => speech.events?.heard(text, final, false));
const rowLabels = () =>
  screen.queryAllByTestId("pantry-to-add-row").map((row) => row.getAttribute("aria-label"));

/** The sheet with its mic found, then the listening view open and listening. */
async function openListening() {
  const view = render(<PantryAddScreen />);

  await settle();
  fireEvent.click(screen.getByTestId("pantry-mic"));
  await settle();

  return view;
}

describe("speaking on iPhone", () => {
  beforeEach(() => {
    stored.clear();
    // Read by the code alone, so its rows are there as the words are.
    Object.assign(state, {
      modelOn: false,
      canReadPhrases: false,
      household: "a",
      offline: false,
      isRead: true,
      items: [],
      suggestions: [suggestion("garlic")],
      matches: [],
    });
    Object.assign(speech, {
      locale: ["en-US"],
      languages: [
        { code: "en", name: "English" },
        { code: "nl", name: "Nederlands" },
      ],
      granted: true,
      permission: true,
      events: null,
    });
    Object.assign(transition, { focused: true, front: true });
    appState.current = "active";
    vi.clearAllMocks();
  });

  it("shows the mic beside the scan button only where the phone hears a language", async () => {
    const view = render(<PantryAddScreen />);

    expect(screen.queryByTestId("pantry-mic")).toBeNull();
    await settle();
    expect(screen.getByTestId("pantry-mic").getAttribute("aria-label")).toBe(
      "groceries.pantry.speak"
    );
    expect(
      screen.getByTestId("pantry-scan").compareDocumentPosition(screen.getByTestId("pantry-mic"))
    ).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    view.unmount();

    Object.assign(speech, { locale: null, languages: [] });
    render(<PantryAddScreen />);
    await settle();
    expect(screen.queryByTestId("pantry-mic")).toBeNull();
  });

  it("keeps the mic offline, where scanning is off", async () => {
    state.offline = true;
    render(<PantryAddScreen />);
    await settle();

    expect(screen.getByTestId("pantry-scan")).toHaveProperty("disabled", true);
    expect(screen.getByTestId("pantry-mic")).toHaveProperty("disabled", false);
  });

  it("listens in place of the field, words as heard and rows as read, the newest words quieter", async () => {
    await openListening();

    expect(speech.listen).toHaveBeenCalledWith(["en-US"]);
    expect(screen.queryByTestId("field")).toBeNull();
    expect(screen.getByTestId("add").textContent).toBe("common.actions.save");
    hear("milk and");
    expect(rowLabels()).toEqual(["groceries.pantry.editEntry milk"]);
    const [milkRow] = screen.getAllByTestId("pantry-to-add-row");

    hear("milk and six eggs");
    expect(rowLabels()).toEqual([
      "groceries.pantry.editEntry milk",
      "groceries.pantry.editEntry eggs, 6",
    ]);
    // The same row, never redrawn as a new one, as the words grow.
    expect(screen.getAllByTestId("pantry-to-add-row")[0]).toBe(milkRow);
    expect(screen.getByTestId("pantry-heard").textContent).toBe("milk and six eggs");

    hear("milk and six eggs", true);
    hear("bread");
    expect(screen.getByTestId("pantry-heard").textContent).toBe("milk and six eggs bread");
    expect(rowLabels()).toHaveLength(3);
  });

  it("starts a phrase's rows again at each pause, keeping the last phrase's", async () => {
    await openListening();
    hear("milk", true);
    hear("milk");

    expect(rowLabels()).toEqual([
      "groceries.pantry.editEntry milk",
      "groceries.pantry.editEntry milk",
    ]);
    hear("butter");
    expect(rowLabels()).toEqual([
      "groceries.pantry.editEntry milk",
      "groceries.pantry.editEntry butter",
    ]);
  });

  it("keeps a row the member removed gone as the phrase's words go on", async () => {
    await openListening();
    hear("milk and eggs");
    const [milkRow] = screen.getAllByTestId("pantry-to-add-row");

    fireEvent.click(
      within(milkRow!).getByText("common.actions.remove", { selector: "[data-menu]" })
    );
    hear("milk and eggs and bread");
    expect(rowLabels()).toEqual([
      "groceries.pantry.editEntry eggs",
      "groceries.pantry.editEntry bread",
    ]);
  });

  it("ends the talk as a row opens, and keeps the row the member corrected", async () => {
    await openListening();
    hear("milk and eggs");
    fireEvent.click(within(screen.getAllByTestId("pantry-to-add-row")[0]!).getByText("milk"));
    expect(speech.abort).toHaveBeenCalled();
    const request = pantryEntry.take() as {
      finish: (stock: { amount: number; unit: null; expiryDate: null }) => boolean;
    };

    act(() => void request.finish({ amount: 2, unit: null, expiryDate: null }));
    hear("milk and eggs and bread");
    expect(rowLabels()).toEqual([
      "groceries.pantry.editEntry milk, 2",
      "groceries.pantry.editEntry eggs",
    ]);
  });

  it("asks the server nothing of a food heard: its row, its step, Change, back and close", async () => {
    state.items = [{ ...kept, id: "p2", ingredientId: "i-milk", name: "milk" }];
    const view = render(<Stack />);

    await settle();
    fireEvent.click(screen.getByTestId("pantry-mic"));
    await settle();
    hear("milk", true);
    fireEvent.click(within(screen.getAllByTestId("pantry-to-add-row")[0]!).getByText("milk"));
    view.rerender(<Stack entry />);
    expect(screen.getByTestId("entry").getAttribute("aria-label")).toBe("milk");
    fireEvent.click(screen.getByTestId("pantry-scan-change"));
    expect(screen.getByTestId("pantry-scan-food")).toHaveProperty("value", "milk");
    view.rerender(<Stack />);
    view.unmount();

    expect(asked.icons.mock.calls.flatMap(([ids]) => ids)).not.toContain("i-milk");
    expect(asked.catalogue).not.toHaveBeenCalledWith("milk");
  });

  it("stops at the big button, takes the last words, and says once how many foods it heard", async () => {
    await openListening();
    hear("milk and eggs");
    fireEvent.click(screen.getByRole("button", { name: "groceries.pantry.stopListening" }));

    expect(speech.stop).toHaveBeenCalledOnce();
    expect(announceOnce).not.toHaveBeenCalled();
    hear("milk and eggs and bread", true);
    act(() => speech.events?.ended("done"));
    expect(rowLabels()).toHaveLength(3);
    expect(announceOnce).toHaveBeenCalledExactlyOnceWith("groceries.pantry.heardFoods 3");
    expect(await screen.findByText("groceries.pantry.talkAgain")).toBeTruthy();
  });

  it("talks again with new words, its rows joining the list", async () => {
    await openListening();
    hear("milk", true);
    act(() => speech.events?.ended("done"));
    fireEvent.click(screen.getByRole("button", { name: "groceries.pantry.speak" }));
    await settle();

    expect(speech.listen).toHaveBeenCalledTimes(2);
    expect(screen.queryByTestId("pantry-heard")).toBeNull();
    hear("eggs");
    expect(screen.getByTestId("pantry-heard").textContent).toBe("eggs");
    expect(rowLabels()).toEqual([
      "groceries.pantry.editEntry milk",
      "groceries.pantry.editEntry eggs",
    ]);
  });

  it("Save stops at once and adds; words that come after add nothing", async () => {
    render(<PantryAddScreen />);
    await settle();
    fireEvent.click(screen.getByTestId("pantry-mic"));
    await settle();
    hear("milk and eggs");
    const late = speech.events!;

    await act(async () => fireEvent.click(screen.getByTestId("add")));

    expect(speech.abort).toHaveBeenCalled();
    expect(addPantryIngredient).toHaveBeenCalledTimes(2);
    act(() => late.heard("milk and eggs and bread", false, false));
    expect(rowLabels()).toEqual([]);
    expect(back).toHaveBeenCalledOnce();
  });

  it("closes the sheet on Save", async () => {
    await openListening();
    hear("milk");
    await act(async () => fireEvent.click(screen.getByTestId("add")));

    expect(addPantryIngredient).toHaveBeenCalledOnce();
    expect(back).toHaveBeenCalledOnce();
  });

  it("stops as the app leaves, as a step opens over it, and as the household switches", async () => {
    const view = await openListening();

    act(() => appState.listeners.forEach((listener) => listener("background")));
    expect(speech.stop).toHaveBeenCalledOnce();
    act(() => speech.events?.ended("done"));

    fireEvent.click(screen.getByRole("button", { name: "groceries.pantry.speak" }));
    await settle();
    transition.focused = false;
    view.rerender(<PantryAddScreen />);
    expect(speech.stop).toHaveBeenCalledTimes(2);
    act(() => speech.events?.ended("done"));

    transition.focused = true;
    view.rerender(<PantryAddScreen />);
    fireEvent.click(screen.getByRole("button", { name: "groceries.pantry.speak" }));
    await settle();
    hear("milk");
    state.household = "b";
    view.rerender(<PantryAddScreen />);
    expect(speech.abort).toHaveBeenCalled();
    expect(rowLabels()).toEqual([]);
  });

  it("goes back to the field on Close, keeping the rows, and closes the sheet from there", async () => {
    await openListening();
    hear("milk");
    fireEvent.click(screen.getByTestId("close"));

    expect(speech.abort).toHaveBeenCalled();
    expect(screen.getByTestId("field")).toBeTruthy();
    expect(back).not.toHaveBeenCalled();
    expect(rowLabels()).toEqual(["groceries.pantry.editEntry milk"]);
    fireEvent.click(screen.getByTestId("close"));
    expect(back).toHaveBeenCalledOnce();
  });

  it("stops listening as the sheet closes", async () => {
    const view = await openListening();

    view.unmount();
    expect(speech.abort).toHaveBeenCalled();
  });

  it("says where the microphone is refused, and listens once it is allowed in Settings", async () => {
    speech.granted = false;
    await openListening();

    expect(speech.listen).not.toHaveBeenCalled();
    expect(screen.getByText("groceries.pantry.micOff")).toBeTruthy();
    fireEvent.click(screen.getByTestId("pantry-mic-settings"));
    expect(openSettings).toHaveBeenCalledOnce();

    speech.permission = false;
    await foreground();
    expect(screen.getByText("groceries.pantry.micOff")).toBeTruthy();
    speech.permission = true;
    await foreground();
    expect(screen.queryByText("groceries.pantry.micOff")).toBeNull();
    speech.granted = true;
    fireEvent.click(screen.getByRole("button", { name: "groceries.pantry.speak" }));
    await settle();
    expect(speech.listen).toHaveBeenCalledOnce();
  });

  it("says where the microphone is refused once listening has begun", async () => {
    await openListening();
    act(() => speech.events?.ended("refused"));

    expect(screen.getByText("groceries.pantry.micOff")).toBeTruthy();
    fireEvent.click(screen.getByTestId("pantry-mic-settings"));
    expect(openSettings).toHaveBeenCalledOnce();
  });

  it("stops where a call takes the microphone, ready to talk again", async () => {
    await openListening();
    hear("milk");
    act(() => speech.events?.ended("done"));

    expect(screen.getByText("groceries.pantry.talkAgain")).toBeTruthy();
    expect(rowLabels()).toEqual(["groceries.pantry.editEntry milk"]);
  });

  it("says where to add the language where the phone can't hear it, and is ready on coming back", async () => {
    await openListening();
    act(() => speech.events?.ended("turned-down"));

    expect(screen.getByText("groceries.pantry.dictationOff English")).toBeTruthy();
    expect(screen.queryByTestId("pantry-mic-settings")).toBeNull();
    expect(screen.queryByTestId("pantry-listen-button")).toBeNull();
    fireEvent.click(screen.getByTestId("close"));
    expect(screen.getByTestId("pantry-mic")).toBeTruthy();
    fireEvent.click(screen.getByTestId("pantry-mic"));
    await settle();
    act(() => speech.events?.ended("turned-down"));
    await foreground();
    expect(screen.queryByText("groceries.pantry.dictationOff English")).toBeNull();
    expect(screen.getByRole("button", { name: "groceries.pantry.speak" })).toBeTruthy();
  });
  it("empties a phrase's rows where its words still changing come to nothing", async () => {
    await openListening();
    hear("milk");
    hear("");
    expect(rowLabels()).toEqual([]);
    hear("milk and eggs");
    hear("and");
    expect(rowLabels()).toEqual([]);
  });

  it("marks the household before iOS asks: a switch while it asks starts nothing", async () => {
    let answer = (_: boolean) => {};

    speech.granted = new Promise((resolve) => (answer = resolve));
    const view = await openListening();

    state.household = "b";
    view.rerender(<PantryAddScreen />);
    await act(async () => answer(true));
    expect(speech.listen).not.toHaveBeenCalled();
  });

  it("drops a word heard after a switch the screen hasn't drawn yet, and its words", async () => {
    await openListening();
    hear("milk", true);
    state.household = "b";
    hear("eggs");

    expect(speech.abort).toHaveBeenCalled();
    expect(rowLabels()).toEqual([]);
    expect(screen.queryByTestId("pantry-heard")).toBeNull();
  });

  it("starts nothing where the app left while iOS asked", async () => {
    let answer = (_: boolean) => {};

    speech.granted = new Promise((resolve) => (answer = resolve));
    await openListening();
    act(() => appState.listeners.forEach((listener) => listener("inactive")));
    act(() => appState.listeners.forEach((listener) => listener("background")));
    await act(async () => answer(true));
    expect(speech.listen).not.toHaveBeenCalled();
    expect(screen.getByText("groceries.pantry.talkAgain")).toBeTruthy();
  });

  it("listens after the permission alert, which only makes the app inactive", async () => {
    let answer = (_: boolean) => {};

    speech.granted = new Promise((resolve) => (answer = resolve));
    await openListening();
    act(() => appState.listeners.forEach((listener) => listener("inactive")));
    await act(async () => answer(true));
    expect(speech.listen).toHaveBeenCalledOnce();
  });

  it("starts nothing where a step opened while iOS asked", async () => {
    let answer = (_: boolean) => {};

    speech.granted = new Promise((resolve) => (answer = resolve));
    const view = await openListening();

    transition.focused = false;
    view.rerender(<PantryAddScreen />);
    await act(async () => answer(true));
    expect(speech.listen).not.toHaveBeenCalled();
  });

  it("goes to stopped, not asking for ever, where asking fails", async () => {
    const failing = Promise.reject(new Error("no permissions module"));

    failing.catch(() => {});
    speech.granted = failing;
    await openListening();

    expect(speech.listen).not.toHaveBeenCalled();
    expect(screen.getByText("groceries.pantry.talkAgain")).toBeTruthy();
  });

  it("holds a scan's late answer while listening, and says it once listening stops", async () => {
    let lookedUp = (_: unknown) => {};

    readBarcode.mockReturnValueOnce(new Promise((resolve) => (lookedUp = resolve)));
    const view = render(<Stack scanner />);

    await settle();
    fireEvent.click(screen.getByTestId("pantry-scan-multiple"));
    read(MILK);
    view.rerender(<Stack />);
    await settle();
    fireEvent.click(screen.getByTestId("pantry-mic"));
    await settle();
    await act(async () => lookedUp({ food: milk, amount: 1, unit: "l" }));
    expect(announce).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "groceries.pantry.stopListening" }));
    act(() => speech.events?.ended("done"));
    expect(announce).toHaveBeenCalledExactlyOnceWith("milk", { queue: true });
  });

  it("opens the sheet to its full height while listening, and gives the lower one back", async () => {
    await openListening();
    expect(setOptions).toHaveBeenLastCalledWith({ sheetAllowedDetents: [1] });
    fireEvent.click(screen.getByTestId("close"));
    expect(setOptions).toHaveBeenLastCalledWith({ sheetAllowedDetents: [0.5, 1] });
  });
});

describe("the On-device Model while speaking", () => {
  const model = () => apple.fake!.state;

  beforeEach(async () => {
    await import("@react-native-ai/apple");
    Object.assign(state, {
      household: "a",
      isRead: true,
      items: [],
      suggestions: [],
      modelOn: true,
      modelRead: true,
      offline: false,
      canReadPhrases: false,
    });
    stored.clear();
    vi.clearAllMocks();
    Object.assign(speech, {
      locale: ["en-US"],
      languages: [
        { code: "en", name: "English" },
        { code: "nl", name: "Nederlands" },
      ],
      granted: true,
      permission: true,
      events: null,
    });
    Object.assign(model(), {
      ios: true,
      availability: "available",
      supportsLocale: true,
      answers: [],
      asked: [],
      locales: [],
    });
    Object.assign(transition, { focused: true, front: true });
    appState.current = "active";
  });

  it("is looked up only once listening opens", async () => {
    const view = render(<PantryAddScreen />);

    await settle();
    expect(model().locales).toEqual([]);
    fireEvent.click(screen.getByTestId("pantry-mic"));
    await waitFor(() => expect(model().locales).toEqual(["en"]));
    view.unmount();
  });

  it("is not looked up until the preference is read", async () => {
    state.modelRead = false;
    model().answers.push(JSON.stringify({ foods: [{ food: "milk", amount: 2 }] }));
    const view = await openListening();

    await settle();
    hear("Two milk.", true);
    await settle();
    expect(model().locales).toEqual([]);
    expect(model().asked).toEqual([]);
    view.unmount();
  });

  it.each([
    ["appleIntelligenceNotEnabled", "groceries.pantry.modelOff"],
    ["modelNotReady", "groceries.pantry.modelNotReady"],
  ] as const)("says why it reads word for word where %s", async (availability, line) => {
    model().availability = availability;
    const view = await openListening();

    expect((await screen.findByTestId("pantry-speak-note")).textContent).toBe(line);
    view.unmount();
  });

  it.each([
    [
      "the language is one it doesn't read",
      { availability: "appleIntelligenceNotEnabled", supportsLocale: false },
      true,
    ],
    ["the iPhone can't run it", { availability: "deviceNotEligible" }, true],
    ["before iOS 26", { ios: false }, true],
    ["the switch is off", { availability: "appleIntelligenceNotEnabled" }, false],
  ] as const)("says only that it reads word for word where %s", async (_, given, modelOn) => {
    Object.assign(model(), given);
    state.modelOn = modelOn;
    const view = await openListening();

    if (modelOn) await waitFor(() => expect(model().locales).toEqual(["en"]));
    await settle();
    expect(screen.queryByTestId("pantry-speak-note")).toBeNull();
    hear("two milk");
    expect((await screen.findByTestId("pantry-speak-note")).textContent).toBe(
      "groceries.pantry.readPlain"
    );
    if (!modelOn) expect(model().locales).toEqual([]);
    view.unmount();
  });

  it("reads while the words are still coming, saying so beside them", async () => {
    let answer!: (text: string) => void;

    model().answers.push(() => new Promise((resolve) => (answer = resolve)));
    const view = await openListening();

    await waitFor(() => expect(model().locales).toEqual(["en"]));
    await settle();
    expect(screen.queryByTestId("pantry-speak-note")).toBeNull();
    hear("Two milk.", true);
    await waitFor(() => expect(model().asked).toHaveLength(1));
    expect(screen.getByTestId("busy")).toBeTruthy();
    expect(screen.getByText("groceries.pantry.listening")).toBeTruthy();
    expect(rowLabels()).toEqual([]);
    answer(JSON.stringify({ foods: ["milk"] }));
    await waitFor(() => expect(rowLabels()).toHaveLength(1));
    expect(screen.queryByTestId("busy")).toBeNull();
    view.unmount();
  });

  it("asks the server's AI where the phone reads nothing, and no one offline", async () => {
    Object.assign(state, { modelOn: false, canReadPhrases: true });
    readPhrase.mockResolvedValueOnce(["milk"]);
    const view = await openListening();

    hear("we have milk", false);
    await settle();
    expect(readPhrase).not.toHaveBeenCalled();
    hear("we have milk", true);
    await waitFor(() => expect(rowLabels()).toEqual(["groceries.pantry.editEntry milk"]));
    expect(readPhrase).toHaveBeenCalledOnce();
    expect(screen.queryByTestId("pantry-speak-note")).toBeNull();

    // An AI read these rows, whoever reads next.
    state.offline = true;
    view.rerender(<PantryAddScreen />);
    expect(screen.queryByTestId("pantry-speak-note")).toBeNull();
    hear("eggs", true);
    await waitFor(() => expect(rowLabels()).toHaveLength(2));
    expect(readPhrase).toHaveBeenCalledOnce();
    expect(screen.getByTestId("pantry-speak-note").textContent).toBe("groceries.pantry.readPlain");
    view.unmount();
  });

  it("keeps a failed phrase's words as a row to try again", async () => {
    Object.assign(state, { modelOn: false, canReadPhrases: true });
    readPhrase.mockRejectedValueOnce(new Error("down")).mockResolvedValueOnce(["milk"]);
    const view = await openListening();

    hear("we have milk", true);
    const unread = await screen.findByTestId("pantry-unread");

    expect(unread.textContent).toContain("groceries.pantry.partUnread");
    expect(unread.textContent).toContain("we have milk");
    expect(rowLabels()).toEqual([]);
    fireEvent.click(screen.getByTestId("pantry-try-again"));
    await waitFor(() => expect(rowLabels()).toEqual(["groceries.pantry.editEntry milk"]));
    expect(screen.queryByTestId("pantry-unread")).toBeNull();
    view.unmount();
  });

  it("Save adds the rows read and stays open for the phrase still being read", async () => {
    let answer!: (foods: string[]) => void;

    Object.assign(state, { modelOn: false, canReadPhrases: true });
    readPhrase
      .mockResolvedValueOnce(["milk"])
      .mockReturnValueOnce(new Promise((resolve) => (answer = resolve)));
    const view = await openListening();

    hear("we have milk", true);
    await waitFor(() => expect(rowLabels()).toHaveLength(1));
    hear("and also eggs", true);
    await waitFor(() => expect(readPhrase).toHaveBeenCalledTimes(2));
    await act(async () => fireEvent.click(screen.getByTestId("add")));
    expect(addPantryIngredient).toHaveBeenCalledOnce();
    expect(back).not.toHaveBeenCalled();
    await act(async () => answer(["eggs"]));
    await waitFor(() => expect(rowLabels()).toEqual(["groceries.pantry.editEntry eggs"]));
    view.unmount();
  });

  it.each([
    ["nothing more", ["milk"], [], true],
    ["a food more", ["milk"], ["eggs"], false],
  ])(
    "Save with a reading out, which brings %s, closes: %j, %j, %s",
    async (_, first, rest, closes) => {
      let answer!: (foods: string[]) => void;

      Object.assign(state, { modelOn: false, canReadPhrases: true });
      readPhrase
        .mockResolvedValueOnce(first)
        .mockReturnValueOnce(new Promise((resolve) => (answer = resolve)));
      const view = await openListening();

      hear("we have milk", true);
      await waitFor(() => expect(rowLabels()).toHaveLength(1));
      hear("and also eggs", true);
      await waitFor(() => expect(readPhrase).toHaveBeenCalledTimes(2));
      await act(async () => fireEvent.click(screen.getByTestId("add")));
      act(() => speech.events?.ended("done"));
      await act(async () => answer(rest));
      await settle();
      expect(back).toHaveBeenCalledTimes(closes ? 1 : 0);
      expect(announceOnce).toHaveBeenCalledTimes(closes ? 0 : 1);
      view.unmount();
    }
  );

  /** Spoken, "milk" read and the rest still out, the listening view closed again. */
  async function restOut() {
    let answer!: (foods: string[]) => void;

    Object.assign(state, { modelOn: false, canReadPhrases: true });
    readPhrase
      .mockResolvedValueOnce(["milk"])
      .mockReturnValueOnce(new Promise((resolve) => (answer = resolve)));
    const view = render(<Stack />);

    await settle();
    fireEvent.click(screen.getByTestId("pantry-mic"));
    await settle();
    hear("we have milk", true);
    await waitFor(() => expect(rowLabels()).toHaveLength(1));
    hear("and also eggs", true);
    await waitFor(() => expect(readPhrase).toHaveBeenCalledTimes(2));
    fireEvent.click(screen.getByTestId("close"));

    return { view, answer: (foods: string[]) => act(async () => answer(foods)) };
  }

  it.each([
    ["a food more keeps", ["eggs"], 0],
    ["nothing more closes", [], 1],
  ])("Save in the scanner waits for a reading that is out: %s it", async (_, rest, closes) => {
    const { view, answer } = await restOut();

    view.rerender(<Stack scanner />);
    await settle();
    await act(async () => fireEvent.click(screen.getByTestId("pantry-scan-save")));
    expect(addPantryIngredient).toHaveBeenCalledOnce();
    expect(dismiss).not.toHaveBeenCalled();
    await answer(rest);
    await settle();
    expect(inScanner().queryAllByTestId("pantry-to-add-row")).toHaveLength(rest.length);
    expect(dismiss.mock.calls).toEqual(Array.from({ length: closes }, () => [2]));
    expect(back).not.toHaveBeenCalled();
    view.unmount();
  });

  it("closes nothing after an empty rest once another screen is over the sheet saved", async () => {
    const { view, answer } = await restOut();

    await act(async () => fireEvent.click(screen.getByTestId("add")));
    transition.front = false;
    view.rerender(<Stack scanner />);
    await answer([]);
    await settle();
    expect(back).not.toHaveBeenCalled();
    expect(dismiss).not.toHaveBeenCalled();
    view.unmount();
  });

  it("stays open for a new talk begun after such a Save", async () => {
    Object.assign(state, { modelOn: false, canReadPhrases: true });
    readPhrase.mockResolvedValueOnce(["milk"]).mockReturnValueOnce(new Promise(() => {}));
    const view = await openListening();

    hear("we have milk", true);
    await waitFor(() => expect(rowLabels()).toHaveLength(1));
    hear("and also eggs", true);
    await waitFor(() => expect(readPhrase).toHaveBeenCalledTimes(2));
    await act(async () => fireEvent.click(screen.getByTestId("add")));
    act(() => speech.events?.ended("done"));
    fireEvent.click(screen.getByRole("button", { name: "groceries.pantry.speak" }));
    await settle();
    expect(speech.listen).toHaveBeenCalledTimes(2);
    expect(back).not.toHaveBeenCalled();
    view.unmount();
  });

  it("lands a reading still out as the view closes, also behind Add", async () => {
    let answer!: (foods: string[]) => void;

    Object.assign(state, { modelOn: false, canReadPhrases: true });
    readPhrase
      .mockResolvedValueOnce(["milk"])
      .mockReturnValueOnce(new Promise((resolve) => (answer = resolve)));
    const view = await openListening();

    hear("we have milk", true);
    await waitFor(() => expect(rowLabels()).toHaveLength(1));
    hear("and also eggs", true);
    await waitFor(() => expect(readPhrase).toHaveBeenCalledTimes(2));
    fireEvent.click(screen.getByTestId("close"));
    await act(async () => fireEvent.click(screen.getByTestId("add")));
    expect(addPantryIngredient).toHaveBeenCalledOnce();
    expect(back).not.toHaveBeenCalled();
    await act(async () => answer(["eggs"]));
    await waitFor(() => expect(rowLabels()).toEqual(["groceries.pantry.editEntry eggs"]));
    view.unmount();
  });

  it("shows the mic where the recogniser lacks the app's language, in the first it has", async () => {
    Object.assign(state, { modelOn: false });
    Object.assign(speech, { locale: null, languages: [{ code: "nl", name: "Nederlands" }] });
    const view = await openListening();

    expect(screen.getByTestId("pantry-language").textContent).toBe("NL");
    expect(speech.listen).toHaveBeenLastCalledWith(["nl-NL"]);
    view.unmount();
  });

  it("listens in the language chosen, and in it again the next time", async () => {
    state.modelOn = false;
    const view = await openListening();
    const button = screen.getByTestId("pantry-language");

    expect(button.textContent).toBe("EN");
    expect(button.getAttribute("aria-label")).toBe("common.language.title");
    fireEvent.click(screen.getByText("Nederlands"));
    act(() => speech.events?.ended("done"));
    await settle();
    expect(button.textContent).toBe("NL");
    fireEvent.click(screen.getByRole("button", { name: "groceries.pantry.speak" }));
    await settle();
    expect(speech.listen).toHaveBeenLastCalledWith(["nl-NL"]);
    view.unmount();

    const again = await openListening();

    expect(speech.listen).toHaveBeenLastCalledWith(["nl-NL"]);
    again.unmount();
  });
});
