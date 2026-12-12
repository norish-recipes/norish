// @vitest-environment jsdom
import { useSettingsBack } from "@/hooks/use-settings-back";
import { renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const layout = vi.hoisted(() => ({ unfolded: true }));
const root = vi.hoisted(() => ({ canGoBack: vi.fn(() => true), goBack: vi.fn() }));
const router = vi.hoisted(() => ({ canGoBack: vi.fn(), back: vi.fn(), replace: vi.fn() }));

vi.mock("react-native", () => ({}));
vi.mock("react-native-safe-area-context", () => ({}));
vi.mock("@/lib/window-layout", async () =>
  (await import("../mocks/window-layout")).windowAt(() =>
    layout.unfolded ? [951, 669, 84] : [466, 678, 84]
  )
);
vi.mock("expo-router", () => ({ router, useNavigation: () => ({ getParent: () => root }) }));

beforeEach(() => {
  vi.clearAllMocks();
  layout.unfolded = true;
  root.canGoBack.mockReturnValue(true);
});

describe("useSettingsBack", () => {
  it("leaves Settings unfolded", () => {
    renderHook(() => useSettingsBack()).result.current?.();
    expect(root.goBack).toHaveBeenCalledOnce();
    expect(router.replace).not.toHaveBeenCalled();
  });

  it("goes home unfolded when a link opened Settings with nothing under it", () => {
    root.canGoBack.mockReturnValue(false);
    renderHook(() => useSettingsBack()).result.current?.();
    expect(root.goBack).not.toHaveBeenCalled();
    expect(router.replace).toHaveBeenCalledExactlyOnceWith("/");
  });

  it("leaves the header's own Back closed", () => {
    layout.unfolded = false;
    expect(renderHook(() => useSettingsBack()).result.current).toBeUndefined();
  });
});
