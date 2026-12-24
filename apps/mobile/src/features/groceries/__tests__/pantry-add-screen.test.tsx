// @vitest-environment jsdom
/** The Add sheet, its scanner and its entry step through their real tiles, list and hook: only
 * native pieces are drawn as plain DOM, and the camera is a fake that the test reads codes into. */
import type { BarcodeScanningResult } from "expo-camera";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { fakeAppleModel } from "../../../../__tests__/mocks/apple-model";
import { pantryAddStart, pantryEntry, usePantryAddSheet } from "../utils/pantry-add-requests";

type Props = {
  children?: React.ReactNode;
  testID?: string;
  style?: Record<string, number>;
  label?: string;
  disabled?: boolean;
  selected?: boolean;
  ref?: React.Ref<HTMLElement>;
  accessibilityLabel?: string;
  accessibilityState?: { selected?: boolean };
  accessibilityActions?: { name: string; label: string }[];
  onAccessibilityAction?: (event: { nativeEvent: { actionName: string } }) => void;
  onAccessibilityTap?: () => void;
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
  canReadPhotos: false,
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
    select({ canReadPhrases: state.canReadPhrases, canReadPhotos: state.canReadPhotos }),
}));
const addPantryIngredient = vi.hoisted(() => vi.fn(async (..._: unknown[]) => "e1"));
const readBarcode = vi.hoisted(() => vi.fn());
const readPhrase = vi.hoisted(() => vi.fn(async (..._: unknown[]): Promise<string[]> => []));
const readPhoto = vi.hoisted(() => vi.fn());
/** The phone's temporary files, and what shrinks one: each photo's own and its smaller copy. */
const files = vi.hoisted(() => ({
  kept: new Set<string>(),
  shrinks: true,
  manipulate: vi.fn(),
  saveAsync: vi.fn(),
}));
const pickPhotos = vi.hoisted(() => vi.fn());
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
  /** The file a press of the shutter gives, or a promise the test settles. */
  picture: vi.fn(),
  /** Whether the camera is ready as it is drawn, else once the test says; its views so far. */
  readyAtOnce: true,
  /** A code it has in view all the time: read again at every render. */
  sees: null as string | null,
  props: null as null | {
    active?: boolean;
    onBarcodeScanned?: (scan: BarcodeScanningResult) => void;
    onMountError?: (event: { message: string }) => void;
    onCameraReady?: () => void;
    enableTorch?: boolean;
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
    ref,
    accessibilityLabel,
    accessibilityState,
    accessibilityActions,
    onAccessibilityAction,
    onAccessibilityTap,
  }: Props) => {
    if (testID && style) styles.set(testID, style);

    return createElement(
      "div",
      {
        ref,
        "data-testid": testID,
        "aria-label": accessibilityLabel,
        "aria-selected": accessibilityState?.selected,
        // VoiceOver's tap on the whole.
        onDoubleClick: onAccessibilityTap,
      },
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
    Image: ({ accessibilityLabel }: Props) => createElement("img", { alt: accessibilityLabel }),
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
    Pressable: ({
      children,
      testID,
      style,
      disabled,
      accessibilityLabel,
      accessibilityState,
      onPress,
    }: Props) => {
      if (testID && style) styles.set(testID, style);

      return createElement(
        "button",
        {
          type: "button",
          "data-testid": testID,
          "aria-label": accessibilityLabel,
          "aria-selected": accessibilityState?.selected,
          disabled,
          onClick: onPress,
        },
        children
      );
    },
  };
});
// The iOS surface only: no static checks, and the permission hook holds what it last read.
vi.mock("expo-camera", async () => {
  const { useEffect, useEffectEvent, useImperativeHandle, useState } = await import("react");

  return {
    CameraView: ({
      ref,
      ...props
    }: NonNullable<typeof camera.props> & { ref?: React.Ref<object> }) => {
      camera.props = props;
      useImperativeHandle(ref, () => ({ takePictureAsync: camera.picture }), []);
      // As iOS does: once for each camera drawn, and nothing is read once it has gone.
      const drawn = useEffectEvent(() => camera.readyAtOnce && props.onCameraReady?.());

      useEffect(() => {
        drawn();

        return () => {
          camera.props = null;
        };
      }, []);
      useEffect(() => {
        if (camera.sees) props.onBarcodeScanned?.(codeOf(camera.sees));
      });

      return <div data-active={String(props.active)} data-testid="camera" />;
    },
    useCameraPermissions: () => {
      const [status, setStatus] = useState(camera.permission);

      return [status, camera.ask, async () => setStatus(camera.permission)];
    },
  };
});
vi.mock("expo-file-system", () => ({
  File: class {
    uri: string;
    constructor(uri: string) {
      this.uri = uri;
    }
    get exists() {
      return files.kept.has(this.uri);
    }
    delete() {
      files.kept.delete(this.uri);
    }
  },
}));
vi.mock("expo-image-manipulator", () => ({
  SaveFormat: { JPEG: "jpeg" },
  ImageManipulator: {
    manipulate: (uri: string, options: object) => {
      files.manipulate(options);

      return {
        renderAsync: async () => {
          if (!files.shrinks) throw new Error("not a picture");

          return {
            saveAsync: async (as: object) => {
              files.saveAsync(as);
              files.kept.add(`${uri}-small`);

              return { uri: `${uri}-small`, width: 200, height: 100, base64: "aGk=" };
            },
          };
        },
      };
    },
  },
}));
vi.mock("@/hooks/use-photo-picker", () => ({ usePhotoPicker: () => ({ pick: pickPhotos }) }));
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
  GlassIconButton: ({ testID, label, selected, onPress }: Props) => (
    <button
      aria-label={label}
      aria-pressed={selected}
      data-testid={testID}
      type="button"
      onClick={onPress}
    />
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
  useWindowLayout: () => ({
    unfolded: false,
    width: 400,
    height: 800,
    sideBar: 0,
    sideBarClose: null,
  }),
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
    pantry: { readBarcode: { query: readBarcode }, readPhoto: { mutate: readPhoto } },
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
  // @boundaries-ignore the barrel is mocked here, so the real hook comes by path
  ...(await import("../../../../../../packages/shared-react/src/groceries/use-grocery-photos")),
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
const codeOf = (data: string): BarcodeScanningResult => ({
  type: "ean13",
  data,
  cornerPoints: [],
  bounds: { origin: { x: 0, y: 0 }, size: { width: 0, height: 0 } },
});
const read = (code: string) => act(() => camera.props?.onBarcodeScanned?.(codeOf(code)));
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
    expect(inScanner().queryByTestId("camera")).toBeNull();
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
    expect(screen.queryByTestId("camera")).toBeNull();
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

  it("Save stays on a part that could not be read, with its Try again", async () => {
    Object.assign(state, { modelOn: false, canReadPhrases: true });
    readPhrase
      .mockResolvedValueOnce(["milk"])
      .mockRejectedValueOnce(new Error("down"))
      .mockResolvedValueOnce(["bread"]);
    const view = await openListening();

    hear("milk", true);
    await waitFor(() => expect(rowLabels()).toHaveLength(1));
    hear("bread", true);
    await screen.findByTestId("pantry-unread");
    await act(async () => fireEvent.click(screen.getByTestId("add")));
    expect(addPantryIngredient).toHaveBeenCalledOnce();
    expect(back).not.toHaveBeenCalled();
    await act(async () => speech.events?.ended("done"));
    expect(announceOnce).toHaveBeenCalledExactlyOnceWith("groceries.pantry.partUnread");
    fireEvent.click(screen.getByTestId("pantry-try-again"));
    await waitFor(() => expect(rowLabels()).toEqual(["groceries.pantry.editEntry bread"]));
    await act(async () => fireEvent.click(screen.getByTestId("add")));
    expect(back).toHaveBeenCalledOnce();
    view.unmount();
  });

  it("says no foods were heard after a talk without a word, not while it goes on", async () => {
    const view = await openListening();

    expect(screen.queryByTestId("pantry-speak-note")).toBeNull();
    act(() => speech.events?.ended("done"));
    expect(screen.getByTestId("pantry-speak-note").textContent).toBe("groceries.pantry.noFoods");
    fireEvent.click(screen.getByText("Nederlands"));
    await settle();
    expect(screen.queryByTestId("pantry-speak-note")).toBeNull();
    view.unmount();
  });

  it("says nothing of foods after a talk the phone turned down", async () => {
    const view = await openListening();

    act(() => speech.events?.ended("turned-down"));
    await foreground();
    expect(screen.getByText("groceries.pantry.talkAgain")).toBeTruthy();
    expect(screen.queryByTestId("pantry-speak-note")).toBeNull();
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
    expect(screen.getByTestId("pantry-part-out").textContent).toContain("and also eggs");
    await act(async () => fireEvent.click(screen.getByTestId("add")));
    expect(addPantryIngredient).toHaveBeenCalledOnce();
    expect(back).not.toHaveBeenCalled();
    expect(screen.getByTestId("pantry-part-out")).toBeTruthy();
    await act(async () => answer(["eggs"]));
    await waitFor(() => expect(rowLabels()).toEqual(["groceries.pantry.editEntry eggs"]));
    expect(screen.queryByTestId("pantry-part-out")).toBeNull();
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

describe("photos on iPhone", () => {
  const box = (left: number) => ({ left, top: 0.4, right: left + 0.1, bottom: 0.6 });
  const item = (name: string, left: number | null) => ({
    name,
    amount: null,
    unit: null,
    box: left === null ? null : box(left),
  });
  /** The photo out: how the server answers it, and whether it was let go of. */
  const asks: { answer: (items: object[]) => void; fail: (why: object) => void; gone: boolean }[] =
    [];
  let taken = 0;
  const scrolled = vi.fn();
  const click = async (testId: string) => {
    fireEvent.click(screen.getByTestId(testId));
    await settle();
  };
  const answerWith = (...items: object[]) => act(async () => asks.at(-1)!.answer(items));
  const failWith = (why: object = new Error("down")) => act(async () => asks.at(-1)!.fail(why));
  /** Reading a photo's bytes back takes more than one turn. */
  const shoot = async () => {
    const before = asks.length;

    await click("pantry-shutter");
    await waitFor(() => expect(asks).toHaveLength(before + 1));
  };
  const rowOf = (name: string) =>
    screen
      .getAllByTestId("pantry-to-add-row")
      .filter((row) => row.getAttribute("aria-label")!.includes(name))
      .at(-1)!;
  const save = () => act(async () => fireEvent.click(screen.getByTestId("add")));

  beforeEach(() => {
    Object.assign(state, {
      household: "a",
      offline: false,
      lookup: true,
      isRead: true,
      items: [],
      suggestions: [suggestion("garlic")],
      matches: [],
      modelOn: false,
      canReadPhrases: false,
      canReadPhotos: true,
    });
    Object.assign(camera, { permission: { granted: true, canAskAgain: true }, props: null });
    Object.assign(transition, { focused: true, front: true });
    Object.assign(speech, { locale: ["en-US"], granted: true, permission: true, events: null });
    Object.assign(files, { shrinks: true });
    Object.assign(camera, { readyAtOnce: true, sees: null });
    // Native measuring, which jsdom has none of.
    Object.assign(HTMLElement.prototype, {
      measureLayout: (_: unknown, done: (...at: number[]) => void) => done(0, 500, 300, 50),
      measure(this: HTMLElement, done: (...at: number[]) => void) {
        done(0, 0, 300, this.dataset.testid ? 300 : 1000);
      },
      scrollTo: scrolled,
    });
    appState.current = "active";
    files.kept.clear();
    asks.length = 0;
    pantryEntry.take();
    vi.clearAllMocks();
    camera.picture.mockReset().mockImplementation(async () => {
      const uri = `file:///camera-${++taken}.jpg`;

      files.kept.add(uri);

      return { uri };
    });
    pickPhotos.mockReset().mockImplementation(async (_source, _options, onPicked) => {
      files.kept.add("file:///picked.png");
      onPicked([{ uri: "file:///picked.png" }]);
    });
    readPhoto.mockReset().mockImplementation(
      (_form: FormData, { signal }: { signal: AbortSignal }) =>
        new Promise((resolve, reject) => {
          const ask = { answer: resolve, fail: reject, gone: false };

          signal.addEventListener("abort", () => {
            ask.gone = true;
            reject(new Error("aborted"));
          });
          asks.push(ask);
        })
    );
  });
  afterEach(() => {
    state.canReadPhotos = false;
  });

  it("takes a photo of what the camera sees: its finds are rows, boxed on it", async () => {
    await openScanner();
    await shoot();

    expect(screen.getByTestId("pantry-photo-reading")).toBeTruthy();
    expect(screen.queryByTestId("camera")).toBeNull();
    const form = readPhoto.mock.calls[0]![0] as FormData;

    expect((form.get("photo") as Blob).type).toBe("image/jpeg");
    expect(form.get("locale")).toBe("en");

    await answerWith(item("milk", 0.1), item("eggs", 0.5), item("bread", null));
    expect(inScanner().getAllByTestId("pantry-to-add-row")).toHaveLength(3);
    expect(screen.getAllByTestId("pantry-photo-find")).toHaveLength(2);
    expect(announce.mock.calls.map(([said]) => said)).toEqual([
      "groceries.pantry.readingPhoto",
      "groceries.pantry.photoFound 3",
    ]);
  });

  it("picks one from the library, reading no code while the picker is open", async () => {
    let close = () => {};

    pickPhotos.mockImplementationOnce(() => new Promise<void>((resolve) => (close = resolve)));
    await openScanner();
    await click("pantry-pick-photo");
    expect(pickPhotos).toHaveBeenCalledWith(
      "library",
      { mediaTypes: ["images"] },
      expect.anything()
    );
    expect(screen.queryByTestId("camera")).toBeNull();
    await act(async () => close());
    expect(camera.props?.active).toBe(true);

    await click("pantry-pick-photo");
    await waitFor(() => expect(asks).toHaveLength(1));
    expect(files.kept.size).toBe(0);
  });

  it("keeps the camera on until the picture is taken, reading no code meanwhile", async () => {
    let give = (_: object) => {};

    camera.picture.mockReturnValueOnce(new Promise((resolve) => (give = resolve)));
    await openScanner();
    await click("pantry-shutter");
    expect(camera.props?.active).toBe(true);
    expect(screen.getByTestId("pantry-shutter")).toHaveProperty("disabled", true);
    read(MILK);
    expect(readBarcode).not.toHaveBeenCalled();
    expect(push).not.toHaveBeenCalled();

    await act(async () => give({ uri: "file:///late.jpg" }));
    expect(screen.queryByTestId("camera")).toBeNull();
  });

  it("lets go of a picture that comes after the scanner closed, file and all", async () => {
    let give = (_: object) => {};

    camera.picture.mockReturnValueOnce(new Promise((resolve) => (give = resolve)));
    await openScanner();
    await click("pantry-shutter");
    await click("pantry-scan-close");
    files.kept.add("file:///late.jpg");
    await act(async () => give({ uri: "file:///late.jpg" }));

    expect(files.kept.size).toBe(0);
    expect(readPhoto).not.toHaveBeenCalled();
  });

  it.each([
    ["read", () => answerWith(item("milk", 0.1))],
    ["not read", () => failWith()],
    ["cancelled", () => click("pantry-photo-cancel")],
  ])("leaves no file of a photo %s", async (_, end) => {
    await openScanner();
    await shoot();
    // Gone before it is sent: the photo itself is in memory.
    expect(files.kept.size).toBe(0);
    await end();
    expect(files.kept.size).toBe(0);
  });

  it("leaves no file of a photo that can't be opened, and says it failed", async () => {
    files.shrinks = false;
    await openScanner();
    await click("pantry-shutter");

    expect(await screen.findByTestId("pantry-photo-failed")).toBeTruthy();
    expect(files.kept.size).toBe(0);
    expect(readPhoto).not.toHaveBeenCalled();
    // Nothing to send again.
    expect(screen.queryByTestId("pantry-photo-retry")).toBeNull();
    await click("pantry-photo-another");
    expect(screen.getByTestId("pantry-shutter")).toBeTruthy();
  });

  it("stays at the camera where that gives no picture, to press again", async () => {
    camera.picture.mockRejectedValueOnce(new Error("no camera"));
    await openScanner();
    await click("pantry-shutter");

    expect(screen.queryByTestId("pantry-photo-failed")).toBeNull();
    expect(screen.getByTestId("pantry-shutter")).toHaveProperty("disabled", false);
    await shoot();
    expect(screen.getByTestId("pantry-photo-reading")).toBeTruthy();
  });

  it("holds the shutter until the camera is ready, again after Take another", async () => {
    const ready = () => act(() => camera.props?.onCameraReady?.());

    camera.readyAtOnce = false;
    await openScanner();
    expect(screen.getByTestId("pantry-shutter")).toHaveProperty("disabled", true);
    ready();
    await shoot();
    await answerWith(item("milk", 0.1));
    await click("pantry-photo-another");
    expect(screen.getByTestId("pantry-shutter")).toHaveProperty("disabled", true);
    ready();
    expect(screen.getByTestId("pantry-shutter")).toHaveProperty("disabled", false);
  });

  // The photo reaches the scanner a moment after its picture does.
  it.each([true, false])(
    "reads no code in view between the picture and its photo, Add multiple: %s",
    async (another) => {
      let give = (_: object) => {};
      const now = vi.spyOn(Date, "now");

      answer(milk, 1, "l");
      await openScanner({ another });
      if (another) read(MILK);
      await settle();
      // Long enough for the same pack to count again.
      now.mockReturnValue(Date.now() + 5000);
      push.mockClear();
      readBarcode.mockClear();
      camera.picture.mockReturnValueOnce(new Promise((resolve) => (give = resolve)));
      await click("pantry-shutter");
      camera.sees = MILK;
      await act(async () => give({ uri: "file:///slow.jpg" }));
      await waitFor(() => expect(asks).toHaveLength(1));
      now.mockRestore();

      expect(screen.getByTestId("pantry-photo-reading")).toBeTruthy();
      expect(push).not.toHaveBeenCalled();
      expect(readBarcode).not.toHaveBeenCalled();
      expect(usePantryAddSheet.getState().packs).toBe(another ? 1 : 0);
    }
  );

  it("reads no code in view between a pick and its photo", async () => {
    await openScanner();
    camera.sees = MILK;
    pickPhotos.mockImplementationOnce(async (_source, _options, onPicked) => {
      await new Promise((resolve) => setTimeout(resolve));
      onPicked([{ uri: "file:///picked.png" }]);
    });
    push.mockClear();
    await click("pantry-pick-photo");
    await waitFor(() => expect(asks).toHaveLength(1));

    expect(push).not.toHaveBeenCalled();
    expect(readBarcode).not.toHaveBeenCalled();
  });

  it("opens the picker once for two taps, and scans on where it fails", async () => {
    let fail = (_: Error) => {};

    pickPhotos.mockImplementationOnce(() => new Promise((_, reject) => (fail = reject)));
    answer(milk, 1, "l");
    await openScanner();
    const pick = screen.getByTestId("pantry-pick-photo");

    fireEvent.click(pick);
    fireEvent.click(pick);
    expect(pickPhotos).toHaveBeenCalledOnce();
    await act(async () => fail(new Error("no picker")));
    expect(camera.props?.active).toBe(true);
    read(MILK);
    expect(push).toHaveBeenCalledWith("/groceries/pantry-entry");
  });

  it("makes the photo smaller, as a JPEG", async () => {
    await openScanner();
    await shoot();

    expect(files.manipulate).toHaveBeenCalledExactlyOnceWith({ maxWidth: 1568, maxHeight: 1568 });
    expect(files.saveAsync).toHaveBeenCalledWith(expect.objectContaining({ format: "jpeg" }));
  });

  it("shows the whole photo, each box where its thing is", async () => {
    await openScanner();
    await shoot();
    await answerWith(item("milk", 0.1));

    // 200 by 100, as wide as the screen's 400.
    expect(styles.get("pantry-photo-frame")).toEqual({ width: 400, height: 200 });
    const { left, top, width, height } = styles.get("pantry-photo-find")!;

    expect([left, top, width, height].map((side) => Math.round(side!))).toEqual([40, 80, 40, 40]);
  });

  it("opens a row on VoiceOver's tap, lit or not", async () => {
    await openScanner();
    await shoot();
    await answerWith(item("milk", 0.1));
    fireEvent.doubleClick(rowOf("milk"));

    expect(push).toHaveBeenCalledWith("/groceries/pantry-entry");
  });

  it.each([
    ["refused", () => {}],
    ["failed", () => act(() => camera.props?.onMountError?.({ message: "no camera" }))],
  ])("without a camera (%s) a read photo comes back, and another is picked", async (why, end) => {
    if (why === "refused") camera.permission = { granted: false, canAskAgain: false };
    const view = await openScanner();

    end();
    await click("pantry-pick-instead");
    await waitFor(() => expect(asks).toHaveLength(1));
    await answerWith(item("milk", 0.1));
    await click("pantry-scan-close");
    view.rerender(<Stack />);
    await click("pantry-scan");
    view.rerender(<Stack scanner />);
    await settle();
    end();
    await settle();

    expect(screen.getAllByTestId("pantry-photo-find")).toHaveLength(1);
    expect(screen.queryByTestId("pantry-photo-another")).toBeNull();
    await click("pantry-photo-pick");
    await waitFor(() => expect(asks).toHaveLength(2));
    await failWith({ data: { refusal: "model_may_not_read_images" } });
    expect(screen.queryByTestId("pantry-photo-back")).toBeNull();
    await click("pantry-photo-pick");
    await waitFor(() => expect(asks).toHaveLength(3));
    await answerWith(item("eggs", 0.5));
    expect(screen.getAllByTestId("pantry-photo-thumb")).toHaveLength(2);
  });

  it("offline, a read photo still opens and lights; only another waits", async () => {
    const view = await openScanner();

    await shoot();
    await answerWith(item("milk", 0.1));
    view.rerender(<Stack />);
    state.offline = true;
    view.rerender(<Stack />);
    expect(screen.getByTestId("pantry-scan")).toHaveProperty("disabled", false);
    await click("pantry-scan");
    view.rerender(<Stack scanner />);
    await settle();
    fireEvent.click(screen.getByTestId("pantry-photo-find"));

    expect(screen.getAllByTestId("pantry-row-lit")).toHaveLength(1);
    expect(screen.getByTestId("pantry-photo-another")).toHaveProperty("disabled", true);
  });

  it("going offline at the camera shows the last photo", async () => {
    const view = await openScanner();

    await shoot();
    await answerWith(item("milk", 0.1));
    await click("pantry-photo-another");
    state.offline = true;
    view.rerender(<Stack scanner />);
    await settle();

    expect(screen.getByTestId("pantry-photo-find")).toBeTruthy();
  });

  it("lights a box with its row, brought into view; the row again opens its step", async () => {
    await openScanner();
    await shoot();
    await answerWith(item("milk", 0.1), item("eggs", 0.5), item("bread", null));
    fireEvent.click(screen.getAllByTestId("pantry-photo-find")[1]!);

    expect(inScanner().getAllByTestId("pantry-row-lit")).toHaveLength(1);
    const lit = () =>
      inScanner()
        .getAllByTestId("pantry-to-add-row")
        .map((row) => row.getAttribute("aria-selected"));

    // Bread has no box, so there is nothing to light it with.
    expect(lit()).toEqual(["false", "true", null]);
    expect(scrolled).toHaveBeenCalledOnce();

    fireEvent.click(within(rowOf("milk")).getByTestId("pantry-to-add-row-menu"));
    expect(lit()).toEqual(["true", "false", null]);
    expect(push).not.toHaveBeenCalled();
    fireEvent.click(within(rowOf("milk")).getByTestId("pantry-to-add-row-menu"));
    expect(push).toHaveBeenCalledWith("/groceries/pantry-entry");
  });

  it("opens a row without a box on the first tap", async () => {
    await openScanner();
    await shoot();
    await answerWith(item("bread", null));
    fireEvent.click(within(rowOf("bread")).getByTestId("pantry-to-add-row-menu"));

    expect(push).toHaveBeenCalledWith("/groceries/pantry-entry");
  });

  it("a second photo only adds rows, and the thumbnails switch between the two", async () => {
    await openScanner();
    await shoot();
    await answerWith(item("milk", 0.1));
    expect(screen.queryByTestId("pantry-photo-thumb")).toBeNull();
    await click("pantry-photo-another");
    expect(screen.getAllByTestId("pantry-photo-thumb")).toHaveLength(1);
    await shoot();
    await answerWith(item("milk", 0.1), item("eggs", 0.5));

    expect(inScanner().getAllByTestId("pantry-to-add-row")).toHaveLength(3);
    const thumbs = screen.getAllByTestId("pantry-photo-thumb");

    expect(thumbs.map((thumb) => thumb.getAttribute("aria-selected"))).toEqual(["false", "true"]);
    expect(screen.getAllByTestId("pantry-photo-find")).toHaveLength(2);
    fireEvent.click(thumbs[0]!);
    expect(screen.getAllByTestId("pantry-photo-find")).toHaveLength(1);
  });

  it("Back keeps a photo being read as a row, which brings it back", async () => {
    const view = await openScanner();

    await shoot();
    await click("pantry-scan-close");
    expect(back).toHaveBeenCalledOnce();
    view.rerender(<Stack />);
    expect(screen.getByTestId("pantry-unread-photo").textContent).toContain("readingPhoto");
    expect(asks[0]!.gone).toBe(false);

    await click("pantry-show-photo");
    expect(push).toHaveBeenCalledWith("/groceries/pantry-scan");
    view.rerender(<Stack scanner />);
    expect(screen.getByTestId("pantry-photo-reading")).toBeTruthy();
    view.rerender(<Stack />);
    await answerWith(item("milk", 0.1));
    expect(screen.queryByTestId("pantry-unread-photo")).toBeNull();
    expect(screen.getAllByTestId("pantry-to-add-row")).toHaveLength(1);
  });

  it("the camera button brings back a photo not read, never dropping it", async () => {
    const view = await openScanner();

    await shoot();
    view.rerender(<Stack />);
    await click("pantry-scan");
    view.rerender(<Stack scanner />);

    expect(asks[0]!.gone).toBe(false);
    expect(screen.getByTestId("pantry-photo-reading")).toBeTruthy();
  });

  it("Cancel drops the photo being read, and so does closing the sheet", async () => {
    const view = await openScanner();

    await shoot();
    await click("pantry-photo-cancel");
    expect(asks[0]!.gone).toBe(true);
    expect(screen.queryByTestId("pantry-unread-photo")).toBeNull();
    await shoot();
    view.unmount();
    expect(asks[1]!.gone).toBe(true);
  });

  it("nothing found: says so, and offers another photo", async () => {
    await openScanner();
    await shoot();
    await answerWith();

    expect(screen.getByTestId("pantry-photo-empty")).toBeTruthy();
    await click("pantry-photo-another");
    expect(screen.getByTestId("pantry-shutter")).toBeTruthy();
  });

  it("failed: tries the same photo again, not while offline", async () => {
    const view = await openScanner();

    await shoot();
    await failWith();
    state.offline = true;
    view.rerender(<Stack scanner />);
    expect(screen.getByTestId("pantry-photo-retry")).toHaveProperty("disabled", true);
    // With a camera too, it can be let go of.
    expect(screen.getByTestId("pantry-photo-cancel")).toBeTruthy();
    state.offline = false;
    view.rerender(<Stack scanner />);
    await click("pantry-photo-retry");
    expect(asks).toHaveLength(2);
    await answerWith(item("milk", 0.1));
    expect(screen.getByTestId("pantry-photo-read")).toBeTruthy();
  });

  it("refused: says the model may not read photos, and goes back to scanning", async () => {
    await openScanner();
    await shoot();
    await failWith({ data: { refusal: "model_may_not_read_images" } });

    expect(inScanner().getByText("groceries.pantry.photoRefusedHint")).toBeTruthy();
    expect(screen.queryByTestId("pantry-photo-retry")).toBeNull();
    await click("pantry-photo-back");
    expect(camera.props?.active).toBe(true);
  });

  it("offline: the photo button is greyed, with words of both", async () => {
    state.offline = true;
    await openScanner();

    expect(screen.getByTestId("pantry-scan")).toHaveProperty("disabled", true);
    expect(screen.getAllByText("groceries.pantry.scanAndPhotosNeedConnection")).toHaveLength(2);
    expect(screen.queryByTestId("pantry-shutter")).toBeNull();
  });

  it("no camera: a photo can still be picked", async () => {
    camera.permission = { granted: false, canAskAgain: false };
    await openScanner();
    await click("pantry-pick-instead");

    await waitFor(() => expect(asks).toHaveLength(1));
  });

  it.each([
    ["failed", "offline", new Error("down")],
    ["refused", "online", { data: { refusal: "model_may_not_read_images" } }],
  ])("no camera: a photo %s can be let go of %s", async (_, connection, why) => {
    camera.permission = { granted: false, canAskAgain: false };
    const view = await openScanner();

    await click("pantry-pick-instead");
    await waitFor(() => expect(asks).toHaveLength(1));
    state.offline = connection === "offline";
    view.rerender(<Stack scanner />);
    await failWith(why);
    await click("pantry-photo-cancel");

    expect(usePantryAddSheet.getState().photos).toMatchObject({ pending: false, photos: [] });
  });

  /** Without a camera a photo failed and the picker is opening; gives the choice made in it. */
  const pickOverFailed = async () => {
    let choose = () => {};

    camera.permission = { granted: false, canAskAgain: false };
    await openScanner();
    await click("pantry-pick-instead");
    await waitFor(() => expect(asks).toHaveLength(1));
    await failWith();
    pickPhotos.mockImplementationOnce(
      (_source, _options, onPicked) =>
        new Promise<void>((resolve) => {
          choose = () => {
            onPicked([{ uri: "file:///chosen.png" }]);
            resolve();
          };
        })
    );
    await click("pantry-photo-pick");

    return () => act(async () => choose());
  };

  it("holds Try again while the picker opens, so the photo chosen is the one read", async () => {
    const choose = await pickOverFailed();

    await click("pantry-photo-retry");
    expect(asks).toHaveLength(1);
    await choose();
    await waitFor(() => expect(asks).toHaveLength(2));
    await failWith();
    expect(screen.getByTestId("pantry-photo-retry")).toHaveProperty("disabled", false);
  });

  it("opens the picker again after one whose photo came while another was read", async () => {
    const choose = await pickOverFailed();
    const photos = usePantryAddSheet.getState().photos!;

    await act(async () => photos.tryAgain(photos.shown!));
    await choose();
    await failWith();
    await click("pantry-photo-pick");

    expect(pickPhotos).toHaveBeenCalledTimes(3);
  });

  it.each(["offline and back", "a thumbnail and back"])(
    "a picture that never came holds nothing after %s, and is let go of late",
    async (way) => {
      let give = (_: object) => {};
      answer(milk, 1, "l");
      const view = await openScanner();

      await shoot();
      await answerWith(item("eggs", 0.5));
      await click("pantry-photo-another");
      camera.picture.mockReturnValueOnce(new Promise((resolve) => (give = resolve)));
      await click("pantry-shutter");
      if (way === "offline and back") {
        state.offline = true;
        view.rerender(<Stack scanner />);
        await settle();
        state.offline = false;
        view.rerender(<Stack scanner />);
      } else await click("pantry-photo-thumb");
      await click("pantry-photo-another");

      expect(screen.getByTestId("pantry-shutter")).toHaveProperty("disabled", false);
      files.kept.add("file:///late.jpg");
      await act(async () => give({ uri: "file:///late.jpg" }));
      expect(files.kept.size).toBe(0);
      expect(screen.queryByTestId("pantry-photo-reading")).toBeNull();
      expect(asks).toHaveLength(1);
      read(MILK);
      expect(push).toHaveBeenCalledWith("/groceries/pantry-entry");
    }
  );

  it("starts each camera with its torch off", async () => {
    const torch = () => screen.getByTestId("pantry-scan-torch");

    await openScanner();
    fireEvent.click(torch());
    expect(camera.props?.enableTorch).toBe(true);
    expect(torch().getAttribute("aria-pressed")).toBe("true");
    await shoot();
    await answerWith(item("milk", 0.1));
    await click("pantry-photo-another");

    expect(camera.props?.enableTorch).toBe(false);
    expect(torch().getAttribute("aria-pressed")).toBe("false");
  });

  it("only scans where the server reads no photos, its torch still there", async () => {
    state.canReadPhotos = false;
    await openScanner();

    expect(screen.getByTestId("pantry-scan").getAttribute("aria-label")).toBe(
      "groceries.pantry.scan"
    );
    expect(screen.queryByTestId("pantry-shutter")).toBeNull();
    expect(screen.queryByTestId("pantry-pick-photo")).toBeNull();
    fireEvent.click(screen.getByTestId("pantry-scan-torch"));
    expect(camera.props?.enableTorch).toBe(true);
  });

  it.each([
    ["being read", false, async () => {}],
    ["failed", false, () => failWith()],
    ["refused", false, () => failWith({ data: { refusal: "model_may_not_read_images" } })],
    ["without finds", true, () => answerWith()],
  ])("Save with a photo %s adds the rows, and closes: %s", async (_, closes, end) => {
    const view = await openScanner();

    await shoot();
    await end();
    view.rerender(<Stack />);
    fireEvent.click(plus("garlic"));
    await save();

    expect(addPantryIngredient).toHaveBeenCalledOnce();
    expect(back).toHaveBeenCalledTimes(closes ? 1 : 0);
  });

  it("Save in the scanner keeps it open while a photo is read", async () => {
    await openScanner();
    fireEvent.click(plus("garlic"));
    await shoot();
    await click("pantry-scan-save");

    expect(addPantryIngredient).toHaveBeenCalledOnce();
    expect(dismiss).not.toHaveBeenCalled();
    await answerWith(item("milk", 0.1));
    await click("pantry-scan-save");
    expect(dismiss).toHaveBeenCalledWith(2);
  });

  // The Save of a talk waits for its phrase; the photo ends before it or after it.
  it.each([
    ["failed", "photo first", false, () => failWith()],
    ["failed", "phrase first", false, () => failWith()],
    ["read", "photo first", false, () => answerWith(item("bread", 0.1))],
    ["read", "phrase first", false, () => answerWith(item("bread", 0.1))],
    ["without finds", "photo first", true, () => answerWith()],
  ])("Save during a talk, the photo %s, %s: closes %s", async (_, order, closes, end) => {
    let heardLast!: (foods: string[]) => void;

    state.canReadPhrases = true;
    readPhrase
      .mockResolvedValueOnce(["milk"])
      .mockReturnValueOnce(new Promise((resolve) => (heardLast = resolve)));
    const view = await openScanner();

    await shoot();
    view.rerender(<Stack />);
    await click("pantry-mic");
    expect(screen.getByTestId("pantry-unread-photo")).toBeTruthy();
    hear("we have milk", true);
    await waitFor(() => expect(rowLabels()).toHaveLength(1));
    hear("and that is all", true);
    await waitFor(() => expect(readPhrase).toHaveBeenCalledTimes(2));
    await save();
    act(() => speech.events?.ended("done"));
    if (order === "photo first") await end();
    await act(async () => heardLast([]));
    await settle();
    if (order === "phrase first") {
      expect(back).not.toHaveBeenCalled();
      await end();
    }

    expect(back).toHaveBeenCalledTimes(closes ? 1 : 0);
    view.unmount();
  });

  it("says what became of a photo only once the microphone is off", async () => {
    const view = await openScanner();

    await shoot();
    view.rerender(<Stack />);
    await click("pantry-mic");
    await answerWith(item("milk", 0.1));
    expect(announce).toHaveBeenCalledTimes(1);
    act(() => speech.events?.ended("done"));
    expect(announce).toHaveBeenLastCalledWith("groceries.pantry.photoFound 1", { queue: true });
    view.unmount();
  });
});
