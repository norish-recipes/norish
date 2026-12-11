// @vitest-environment jsdom
import { useSettingsBack } from "@/hooks/use-settings-back";
import { renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const layout = vi.hoisted(() => ({ unfolded: true }));
const root = vi.hoisted(() => ({ canGoBack: vi.fn(() => true), goBack: vi.fn() }));
const router = vi.hoisted(() => ({ canGoBack: vi.fn(), back: vi.fn(), replace: vi.fn() }));

vi.mock("@/lib/window-layout", () => ({ useWindowLayout: () => layout }));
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
