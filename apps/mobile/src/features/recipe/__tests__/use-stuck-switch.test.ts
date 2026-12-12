import { describe, expect, it, vi } from "vitest";

vi.mock("react-native-reanimated", () => ({}));
vi.mock("react-native-worklets", () => ({}));

const { canLoseReserve } = await import("../hooks/use-stuck-switch");

describe("the height kept for a tab", () => {
  const LEAST = 500;

  it.each([
    { tab: "tall enough to fill the page", height: 500, past: 0, goes: true },
    { tab: "shorter, with the switch stuck", height: 300, past: 0, goes: false },
    { tab: "shorter, not scrolled back far enough", height: 300, past: -199, goes: false },
    { tab: "shorter, scrolled back as far as it is short", height: 300, past: -200, goes: true },
    { tab: "taller, scrolled further than it reaches", height: 700, past: 201, goes: false },
    { tab: "taller, scrolled to its end", height: 700, past: 200, goes: true },
    { tab: "not measured yet", height: undefined, past: -1000, goes: false },
    { tab: "just shown, measured at 0", height: 0, past: -1000, goes: false },
  ])("goes: $goes, for a tab $tab", ({ height, past, goes }) => {
    expect(canLoseReserve(height, LEAST, past)).toBe(goes);
  });
});
