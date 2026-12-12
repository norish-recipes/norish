import { describe, expect, it, vi } from "vitest";

vi.mock("react-native-reanimated", () => ({}));
vi.mock("react-native-worklets", () => ({}));
vi.mock("react-native", () => ({ I18nManager: { isRTL: false } }));
vi.mock("react-native-safe-area-context", () => ({}));

const { windowLayout } = await import("@/lib/window-layout");
const { restToKeep } = await import("../hooks/use-stuck-switch");

describe("the height kept for a tab", () => {
  const LEAST = 500;
  const STUCK_AT = 400;

  it.each([
    { page: "partly scrolled, on a shorter tab", height: 300, past: -60, kept: 440 },
    { page: "partly scrolled, on one just too short", height: 439, past: -60, kept: 440 },
    { page: "partly scrolled, on one that just reaches", height: 440, past: -60, kept: undefined },
    { page: "partly scrolled, on a longer tab", height: 700, past: -60, kept: undefined },
    { page: "stuck, on a shorter tab", height: 300, past: 0, kept: 500 },
    { page: "further than that, on a shorter tab", height: 300, past: 250, kept: 500 },
    { page: "stuck, on a longer tab", height: 500, past: 0, kept: undefined },
    { page: "not scrolled back far enough", height: 300, past: -199, kept: 301 },
    { page: "scrolled back as far as the tab is short", height: 300, past: -200, kept: undefined },
    { page: "just under its top, on a tiny tab", height: 50, past: -399, kept: 101 },
    { page: "at its top, on a tiny tab", height: 50, past: -STUCK_AT, kept: undefined },
    { page: "pulled past its top, on a tiny tab", height: 50, past: -430, kept: undefined },
    { page: "partly scrolled, on an unmeasured tab", height: undefined, past: -60, kept: 440 },
    { page: "partly scrolled, on a tab measured at 0", height: 0, past: -60, kept: 440 },
    {
      page: "at its top, on an unmeasured tab",
      height: undefined,
      past: -STUCK_AT,
      kept: undefined,
    },
  ])("is $kept with the page $page", ({ height, past, kept }) => {
    const rest = restToKeep({ height, least: LEAST, past, stuckAt: STUCK_AT });

    expect(rest === undefined ? undefined : LEAST + rest).toBe(kept);
  });

  it("is none before the switch is laid out", () => {
    const tab = { height: undefined, least: LEAST };

    expect(restToKeep({ ...tab, past: -Infinity, stuckAt: Infinity })).toBeUndefined();
  });

  it("goes for a short tab at the top of the unfolded Duo's page", () => {
    const { stick, tabLeast } = windowLayout(951, 669, 84).tabSwitch;
    const least = tabLeast(0, 96);
    const stuckAt = 176 - stick(0);
    const tab = { height: 120, least, stuckAt };

    expect(restToKeep({ ...tab, past: 0 })).toBe(0);
    expect(restToKeep({ ...tab, past: -stuckAt })).toBeUndefined();
  });
});
