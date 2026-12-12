import { describe, expect, it, vi } from "vitest";

vi.mock("react-native-reanimated", () => ({}));
vi.mock("react-native-worklets", () => ({}));
vi.mock("react-native", () => ({ I18nManager: { isRTL: false } }));
vi.mock("react-native-safe-area-context", () => ({}));

const { windowLayout } = await import("@/lib/window-layout");
const { canLoseReserve } = await import("../hooks/use-stuck-switch");

describe("the height kept for a tab", () => {
  const LEAST = 500;
  const STUCK_AT = 400;

  it.each([
    { tab: "tall enough to fill the page", height: 500, past: 0, goes: true },
    { tab: "shorter, with the switch stuck", height: 300, past: 0, goes: false },
    { tab: "shorter, not scrolled back far enough", height: 300, past: -199, goes: false },
    { tab: "shorter, scrolled back as far as it is short", height: 300, past: -200, goes: true },
    { tab: "taller, scrolled further than it reaches", height: 700, past: 201, goes: false },
    { tab: "taller, scrolled to its end", height: 700, past: 200, goes: true },
    { tab: "shorter than the page's top, just under it", height: 50, past: -399, goes: false },
    { tab: "shorter than the page's top, at it", height: 50, past: -STUCK_AT, goes: true },
    { tab: "shorter than the page's top, pulled past it", height: 50, past: -430, goes: true },
    { tab: "not measured yet", height: undefined, past: -1000, goes: false },
    { tab: "just shown, measured at 0", height: 0, past: -1000, goes: false },
  ])("goes: $goes, for a tab $tab", ({ height, past, goes }) => {
    expect(canLoseReserve({ height, least: LEAST, past, stuckAt: STUCK_AT })).toBe(goes);
  });

  it("goes for a short tab at the top of the unfolded Duo's page", () => {
    const { stick, tabLeast } = windowLayout(951, 669, 84).tabSwitch;
    const least = tabLeast(0, 96);
    const stuckAt = 176 - stick(0);
    const tab = { height: 120, least, stuckAt };

    expect(canLoseReserve({ ...tab, past: 0 })).toBe(false);
    expect(canLoseReserve({ ...tab, past: -stuckAt })).toBe(true);
  });
});
