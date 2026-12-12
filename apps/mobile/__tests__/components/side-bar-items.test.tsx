// @vitest-environment jsdom
import { renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import type { Timer } from "@norish/shared-react/recipes/timers";

vi.mock("react-native", () => ({ I18nManager: {}, Text: () => null, View: () => null }));
vi.mock("@/components/icon", () => ({ Ionicons: () => null }));
vi.mock("@/components/glass", () => ({ GlassSurface: () => null }));
vi.mock("@/components/pressable-scale", () => ({ PressableScale: () => null }));
vi.mock("@/components/timer-glance", () => ({
  useTimersName: () => "Timers",
  useTimersLabel: () => "spoken",
}));
vi.mock("@/hooks/use-accent-text-color", () => ({ useAccentTextColor: () => "accent" }));
vi.mock("@/lib/window-layout", async () => {
  const { windowAt } = await import("../mocks/window-layout");

  return windowAt(() => [466, 678, 84]);
});
vi.mock("react-native-safe-area-context", () => ({}));
vi.mock("expo-router", () => ({
  useRouter: () => ({ push: vi.fn() }),
}));
vi.mock("react-intl", () => ({
  useIntl: () => ({ formatMessage: ({ id }: { id: string }) => id }),
}));

const { useTimerBarItems } = await import("@/components/side-bar-items");
const { useTimerStore } = await import("@norish/shared-react/recipes/timers");

const timer = (id: string, status: Timer["status"], remainingMs: number): Timer => ({
  id,
  recipeId: "r",
  label: id,
  originalDurationMs: 600_000,
  remainingMs,
  status,
  lastTickAt: null,
});

const badge = (timers: Timer[]) => {
  useTimerStore.setState({ timers });
  const [item] = renderHook(() => useTimerBarItems()).result.current;

  return item?.type === "button" ? item.badge?.value : undefined;
};

describe("useTimerBarItems", () => {
  it("shows the soonest running timer's time left", () => {
    expect(badge([timer("a", "running", 300_000), timer("b", "running", 90_000)])).toBe("1:30");
  });

  it("adds the capsule's dot when one timer is done while another runs", () => {
    expect(badge([timer("a", "completed", 0), timer("b", "running", 90_000)])).toBe("1:30 •");
  });

  it("says Done once every timer is done", () => {
    expect(badge([timer("a", "completed", 0)])).toBe("common.timer.done");
  });
});
