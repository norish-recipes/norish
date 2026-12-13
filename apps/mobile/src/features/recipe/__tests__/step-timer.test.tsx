// @vitest-environment jsdom
import type { ReactNode, Ref } from "react";
import React from "react";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type Props = {
  testID?: string;
  accessibilityLabel?: string;
  accessibilityRole?: string;
  accessibilityState?: { selected?: boolean };
  children?: ReactNode;
  onPress?: () => void;
  ref?: Ref<HTMLDivElement>;
};

const RECIPE = {
  id: "r",
  name: "Stew",
  systemUsed: "metric",
  steps: [{ step: "Simmer for 10 minutes.", systemUsed: "metric", order: 0, images: [] }],
};

vi.mock("react-native", () => {
  // The innermost view with a press takes it, as React Native's responder does.
  const Host = ({
    testID,
    accessibilityLabel,
    accessibilityRole,
    accessibilityState,
    children,
    onPress,
    ref,
  }: Props) => (
    <div
      ref={ref}
      aria-label={accessibilityLabel}
      aria-selected={accessibilityState?.selected}
      data-testid={testID}
      role={accessibilityRole}
      onClick={(event) => {
        if (!onPress) return;
        event.stopPropagation();
        onPress();
      }}
    >
      {children}
    </div>
  );

  return {
    I18nManager: { isRTL: false },
    ActionSheetIOS: {},
    Linking: {},
    Pressable: Host,
    Text: Host,
    View: Host,
    useWindowDimensions: () => ({ fontScale: 1 }),
  };
});
vi.mock("@/components/icon", () => ({ Ionicons: () => null }));
vi.mock("@/components/server-image", () => ({ ServerImage: () => null }));
vi.mock("@/components/timer-ring", () => ({ TimerRing: () => null }));
vi.mock("@/lib/haptics", () => ({ lightImpact: () => {}, mediumImpact: () => {} }));
vi.mock("expo-router", () => ({ useRouter: () => ({}) }));
vi.mock("heroui-native", () => ({ useThemeColor: (names: string[]) => names }));
vi.mock("react-intl", () => ({
  useIntl: () => ({
    formatMessage: ({ id }: { id: string }, values?: Record<string, unknown>) =>
      values ? `${id} ${Object.values(values).join(" ")}` : id,
  }),
}));
vi.mock("@norish/shared-react/platform", () => ({ usePlatform: () => ({ navigation: {} }) }));
vi.mock("@norish/shared-react/config", () => ({
  useTimersEnabledQuery: () => ({ timersEnabled: true }),
  useTimerKeywordsQuery: () => ({
    timerKeywords: { enabled: true, hours: ["hours"], minutes: ["minutes"], seconds: ["seconds"] },
  }),
}));
vi.mock("@norish/shared-react/recipes", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@norish/shared-react/recipes")>()),
  useLoadedPageRecipe: () => RECIPE,
  usePageAbilities: () => ({ timers: true }),
  usePageIngredients: () => [],
  useRecipeLinksOpen: () => false,
}));
vi.mock("../components/step-ingredients-line", () => ({ StepIngredientsLine: () => null }));
vi.mock("../components/tint", () => ({ useTint: () => null }));
vi.mock("../hooks/use-page-routes", () => ({ usePageRoutes: () => ({}) }));
vi.mock("@/lib/notification-permission", () => ({ askNotificationPermission: async () => {} }));

const { StepsSection } = await import("../components/steps-section");
const { useTimerStore } = await import("@norish/shared-react/recipes/timers");

describe("a timer in a step's sentence", () => {
  beforeEach(() => {
    useTimerStore.setState({ timers: [] });
    vi.stubGlobal("requestAnimationFrame", (run: () => void) => (run(), 0));
    // Where the sentence drew the chip, which its button is laid over.
    Object.assign(HTMLElement.prototype, {
      measureLayout: (_: unknown, done: (...frame: number[]) => void) => done(60, 0, 90, 24),
    });
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    Reflect.deleteProperty(HTMLElement.prototype, "measureLayout");
  });

  it("starts on a press, and leaves the step as it was", () => {
    render(<StepsSection />);
    const selected = () => screen.getByTestId("recipe-step-1-toggle").getAttribute("aria-selected");

    act(() => {
      fireEvent.click(
        screen.getByRole("button", { name: "recipes.cookMode.startTimer 10 minutes" })
      );
    });

    expect(useTimerStore.getState().timers).toMatchObject([{ id: "r-s0-0", status: "running" }]);
    expect(selected()).toBe("false");

    fireEvent.click(screen.getByTestId("recipe-step-1-toggle"));

    expect(selected()).toBe("true");
    expect(useTimerStore.getState().timers).toHaveLength(1);
  });
});
