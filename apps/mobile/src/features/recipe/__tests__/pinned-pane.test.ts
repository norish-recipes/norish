import { describe, expect, it, vi } from "vitest";

vi.mock("react-native", () => ({ ScrollView: () => null }));
vi.mock("react-native-reanimated", () => import("../../../../__tests__/mocks/reanimated"));
vi.mock("react-native-safe-area-context", () => ({}));
vi.mock("@/lib/window-layout", async () =>
  (await import("../../../../__tests__/mocks/window-layout")).windowAt(() => [402, 874, 0])
);

const { pinnedOffset } = await import("../components/pinned-pane");

const row = { top: 300, height: 1200 };

describe("pinnedOffset", () => {
  it("rests in its row until the page brings the row under the top", () => {
    expect(pinnedOffset(0, 20, row, 600)).toBe(0);
    expect(pinnedOffset(280, 20, row, 600)).toBe(0);
  });

  it("follows the scroll from there, staying 20 pt under the top", () => {
    expect(pinnedOffset(480, 20, row, 600)).toBe(200);
  });

  it("stops at the row's end", () => {
    expect(pinnedOffset(2000, 20, row, 600)).toBe(600);
  });

  it("never moves in a row no taller than itself", () => {
    expect(pinnedOffset(900, 20, { top: 300, height: 500 }, 600)).toBe(0);
  });
});
