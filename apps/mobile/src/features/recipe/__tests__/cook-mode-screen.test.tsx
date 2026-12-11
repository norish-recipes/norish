// @vitest-environment jsdom
import type { ReactNode } from "react";
import React from "react";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const query = vi.hoisted(() => ({ recipe: null as object | null, state: "loading" }));
const back = vi.hoisted(() => vi.fn());
const setHostOptions = vi.hoisted(() => vi.fn());
// The Duo's side bar is iOS's right inset; 0 on an iPhone.
const insets = vi.hoisted(() => ({ top: 0, bottom: 0, left: 0, right: 0 }));
type Item = { identifier?: string; onPress?: () => void };
const header = vi.hoisted(() => ({ shown: false, right: [] as Item[] }));
// The side bar's timer badge, as cook mode hands it to the bar items.
const badge = vi.hoisted(() => ({ press: undefined as (() => void) | undefined }));

type Props = { testID?: string; children?: ReactNode; onPress?: () => void };
const host = ({ testID, children, onPress }: Props) => (
  <div data-testid={testID} onClick={onPress}>
    {children}
  </div>
);

vi.mock("react-native", () => ({
  View: host,
  Text: host,
  Pressable: host,
  ScrollView: host,
  Image: host,
  StyleSheet: { absoluteFill: {} },
  useWindowDimensions: () =>
    insets.right ? { width: 466, height: 678 } : { width: 402, height: 874 },
}));
vi.mock("react-native-gesture-handler", () => ({
  Directions: { LEFT: 2, RIGHT: 1 },
  GestureDetector: ({ children }: Props) => children,
  useCompetingGestures: () => ({}),
  useFlingGesture: () => ({}),
}));
vi.mock("react-native-reanimated", () => import("../../../../__tests__/mocks/reanimated"));
vi.mock("expo-haptics", () => ({}));
vi.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => insets,
}));
vi.mock("@expo/vector-icons/Ionicons", () => ({ default: () => null }));
vi.mock("@/components/glass", () => ({
  GlassCloseButton: ({ testID, onPress }: Props) => (
    <button data-testid={testID} type="button" onClick={onPress} />
  ),
}));
vi.mock("@/hooks/use-resolved-color-scheme", () => ({ useResolvedColorScheme: () => "light" }));
vi.mock("@/components/server-image", () => ({ ServerImage: () => null }));
vi.mock("@/lib/tab-bar-visibility", () => ({ useHideTabBar: () => {} }));
vi.mock("@/components/side-bar-items", () => ({
  useTimerBarItems: (onTimers?: () => void) => {
    badge.press = onTimers;

    return [];
  },
}));
vi.mock("@/lib/i18n/use-text", () => ({ useText: () => (id: string) => id }));
vi.mock("expo-router", () => ({
  Stack: {
    Screen: ({
      options,
    }: {
      options: { headerShown: boolean; unstable_headerRightItems: () => Item[] };
    }) => {
      header.shown = options.headerShown;
      header.right = options.unstable_headerRightItems();

      return null;
    },
  },
  useLocalSearchParams: () => ({ id: "missing" }),
  useRouter: () => ({ back }),
  useNavigation: () => ({
    getParent: () => ({ getParent: () => ({ setOptions: setHostOptions }) }),
  }),
}));
vi.mock("heroui-native", () => ({ useThemeColor: (names: string[]) => names }));
vi.mock("react-intl", () => ({
  useIntl: () => ({ formatMessage: ({ id }: { id: string }) => id }),
}));
vi.mock("@trpc/client", () => ({
  TRPCClientError: class TRPCClientError extends Error {
    data = { code: "NOT_FOUND" };
  },
}));
vi.mock("@norish/shared-react/config", () => ({
  useTimersEnabledQuery: () => ({ timersEnabled: true }),
}));
vi.mock("@norish/shared-react/ingredients", () => ({ useIngredientIcons: () => {} }));
vi.mock("@norish/shared-react/reader", () => ({ useDevicePreference: () => ["default"] }));
vi.mock("@norish/shared-react/recipes", () => ({
  useRecipeQuery: () => query,
  LoadedPageRecipe: ({ children }: Props) => children,
  useLoadedPageRecipe: () => query.recipe,
  resolveCookingModeSteps: () => [],
  clampStep: () => 0,
  useRecipePageStore: (pick: (state: object) => unknown) =>
    pick({ wakeLock: "held", setWakeLock: () => {} }),
}));
vi.doMock("../components/cook-bar", () => ({
  BAR_BOTTOM: 34,
  BAR_HEIGHT: 48,
  BAR_SIDE: 20,
  COOK_PILL: {},
  CookBar: () => null,
}));
vi.doMock("../components/cook-steps", () => ({ CookSteps: () => null }));
vi.doMock("../components/cook-ingredients", () => ({ CookIngredients: () => null }));
vi.doMock("@/components/fade-edge", () => ({ FadeEdge: () => null }));
vi.doMock("@/lib/hinge-probe", () => ({ HingeProbe: () => null }));
vi.doMock("../components/timer-list", () => ({
  GlassTimerList: () => <div data-testid="glass-timer-list" />,
  TimerScrim: () => null,
}));
vi.doMock("../components/tint", () => ({ TintContext: ({ children }: Props) => children }));
for (const path of ["../components/timer-pill", "../utils/dish-tint"]) {
  vi.doMock(path, () => ({}));
}

const { CookModeScreen } = await import("../screens/cook-mode-screen");

describe("CookModeScreen before its recipe loads", () => {
  beforeEach(() => {
    query.recipe = null;
    query.state = "loading";
    back.mockClear();
    setHostOptions.mockClear();
    insets.right = 0;
  });

  it("turns off the hosting route's back swipe while open, so a swipe never pops cook mode", () => {
    const { unmount } = render(<CookModeScreen />);

    expect(setHostOptions).toHaveBeenLastCalledWith({ gestureEnabled: false });
    unmount();
    expect(setHostOptions).toHaveBeenLastCalledWith({ gestureEnabled: true });
  });

  it("closes while the recipe is still loading, offline without it too", () => {
    render(<CookModeScreen />);

    fireEvent.click(screen.getByTestId("cook-close"));

    expect(back).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId("recipe-not-found")).toBeNull();
  });

  it("shows the Recipe screen's not-found state for a deleted recipe, and closes", () => {
    query.state = "not-found";
    render(<CookModeScreen />);

    expect(screen.getByTestId("recipe-not-found")).toBeTruthy();
    fireEvent.click(screen.getByTestId("cook-close"));
    expect(back).toHaveBeenCalledTimes(1);
  });

  it("puts Close in the side bar as a header item where there is one, with no glass button", () => {
    insets.right = 84;
    render(<CookModeScreen />);

    expect(screen.queryByTestId("cook-close")).toBeNull();
    expect(header.shown).toBe(true);
    expect(header.right.map((item) => item.identifier)).toEqual(["cook-close"]);
    header.right[0]?.onPress?.();
    expect(back).toHaveBeenCalledTimes(1);
  });

  it("keeps the glass Close and no header on an iPhone", () => {
    render(<CookModeScreen />);

    expect(screen.getByTestId("cook-close")).toBeTruthy();
    expect(header.shown).toBe(false);
  });
});

describe("CookModeScreen beside a side bar", () => {
  beforeEach(() => {
    insets.right = 84;
    query.recipe = {
      id: "r1",
      name: "Soup",
      categories: [],
      steps: [],
      recipeIngredients: [],
      systemUsed: "metric",
      totalMinutes: 0,
    };
  });

  it("opens the glass timer list from the timer badge and closes it from the badge again", () => {
    render(<CookModeScreen />);

    expect(screen.queryByTestId("glass-timer-list")).toBeNull();
    act(() => badge.press?.());
    expect(screen.getByTestId("glass-timer-list")).toBeTruthy();
    act(() => badge.press?.());
    expect(screen.queryByTestId("glass-timer-list")).toBeNull();
  });
});
