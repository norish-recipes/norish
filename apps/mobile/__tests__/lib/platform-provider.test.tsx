// @vitest-environment jsdom
import type { ComponentProps, ReactNode } from "react";
import React from "react";
import { MobilePlatformProvider } from "@/lib/platform/platform-provider";
import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { usePlatform } from "@norish/shared-react/platform";

type Screen = { key: string; name?: string; presentation?: string };

// The screens from the root up; the last one is in front.
const nav = vi.hoisted(() => ({ screens: [] as Screen[] }));
const router = vi.hoisted(() => ({
  back: vi.fn(),
  push: vi.fn(),
  replace: vi.fn(),
  canGoBack: () => true,
}));

vi.mock("expo-router", () => ({
  router,
  useRouter: () => router,
  useNavigationContainerRef: () => ({
    getRootState: () => ({ routes: [{ key: "tabs", state: { routes: nav.screens } }] }),
    getCurrentRoute: () => nav.screens.at(-1),
    getCurrentOptions: () => ({ presentation: nav.screens.at(-1)?.presentation }),
  }),
  useRootNavigationState: () => ({ key: "root" }),
  useIsFocused: () => true,
  useNavigation: () => ({ addListener: () => () => {} }),
}));
const show = vi.hoisted(() => vi.fn());
const announce = vi.hoisted(() => vi.fn());

vi.mock("react-native", () => ({
  AccessibilityInfo: { announceForAccessibility: announce },
  Platform: { OS: "ios" },
}));
vi.mock("heroui-native", () => ({ useToast: () => ({ toast: { show } }) }));
vi.mock("react-intl", () => ({ useIntl: () => ({ formatMessage: () => "" }) }));
vi.mock("@/lib/platform/app-toast", () => ({ ACTION_MS: 8000, AppToast: () => null }));
vi.mock("@/lib/storage/mmkv", () => ({ storage: { getString: () => undefined } }));
vi.mock("@/lib/offline/engine", () => ({ offlineEngine: {} }));
vi.mock("@/lib/network/server-address", () => ({
  ServerAddressContext: React.createContext(null),
  subscribeServerAddressChange: vi.fn(),
}));
vi.mock("@/lib/auth/auth-session-sync", () => ({
  publishSignedOut: vi.fn(),
  getAuthTransportSnapshot: vi.fn(),
}));

const session = {} as ComponentProps<typeof MobilePlatformProvider>["session"];
const wrapper = ({ children }: { children: ReactNode }) => (
  <MobilePlatformProvider endSession={vi.fn()} session={session}>
    {children}
  </MobilePlatformProvider>
);
const toRecipe = (id = "b") =>
  renderHook(() => usePlatform().navigation, { wrapper }).result.current.toRecipe(id);
const page = (id: string) => ({ pathname: "/recipe/[id]", params: { id } });
const sheet = { key: "sheet", presentation: "formSheet" };
const scanner = { key: "scanner", name: "pantry-scan", presentation: "fullScreenModal" };
const settle = () => act(() => vi.runAllTimersAsync());

describe("a toast", () => {
  it("is announced with its action, and times itself where that is nowhere else", () => {
    const { toast } = renderHook(() => usePlatform(), { wrapper }).result.current;

    toast.show({ severity: "success", title: "Saved" });
    expect(announce).toHaveBeenLastCalledWith("Saved");
    expect(show).toHaveBeenLastCalledWith(expect.objectContaining({ duration: 4000 }));
    toast.show({ severity: "success", title: "Imported", actionLabel: "View" });
    expect(announce).toHaveBeenLastCalledWith("Imported, View");
    expect(show).toHaveBeenLastCalledWith(expect.objectContaining({ duration: 8000 }));
    const cleared = { title: "2 groceries cleared", actionLabel: "Undo", onlyHere: true };
    toast.show({ severity: "success", ...cleared });
    expect(announce).toHaveBeenLastCalledWith("2 groceries cleared, Undo");
    expect(show).toHaveBeenLastCalledWith(expect.objectContaining({ duration: "persistent" }));
  });
});

describe("the recipe a toast opens", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    nav.screens = [{ key: "home" }];
    router.back.mockReset().mockImplementation(() => void nav.screens.pop());
    router.push.mockReset();
  });
  afterEach(() => vi.useRealTimers());

  it("opens at once with no sheet open", () => {
    toRecipe();

    expect(router.back).not.toHaveBeenCalled();
    expect(router.push).toHaveBeenCalledWith(page("b"));
  });

  it("closes every sheet and full-screen modal first", async () => {
    nav.screens.push(sheet, scanner, { ...sheet, key: "entry" });
    toRecipe();
    expect(router.push).not.toHaveBeenCalled();

    await settle();
    expect(router.back).toHaveBeenCalledTimes(3);
    expect(router.push).toHaveBeenCalledExactlyOnceWith(page("b"));
  });

  it.each([
    ["the recipe's viewer", { key: "v", name: "viewer", presentation: "fullScreenModal" }],
    ["cook mode, whose inner screen names no presentation", { key: "c", name: "index" }],
  ])("opens at once over %s, which stays under it", (_, screen) => {
    nav.screens.push(screen);
    toRecipe();

    expect(router.back).not.toHaveBeenCalled();
    expect(router.push).toHaveBeenCalledWith(page("b"));
  });

  it("gives up on a sheet that does not close", async () => {
    nav.screens.push(sheet);
    router.back.mockImplementation(() => {});
    toRecipe();

    await act(() => vi.advanceTimersByTimeAsync(4000));
    expect(router.back).toHaveBeenCalledOnce();
    expect(router.push).not.toHaveBeenCalled();
  });

  it("closes once for two taps, and opens the last one's recipe", async () => {
    nav.screens.push(sheet);
    router.back.mockImplementation(() => void setTimeout(() => nav.screens.pop(), 100));
    toRecipe("b");
    toRecipe("c");

    await settle();
    expect(router.back).toHaveBeenCalledOnce();
    expect(router.push).toHaveBeenCalledExactlyOnceWith(page("c"));
  });

  it("drops the tap when a new page opens while the sheet closes", async () => {
    nav.screens.push(sheet);
    toRecipe();
    nav.screens.push({ key: "elsewhere" });

    await settle();
    expect(router.back).toHaveBeenCalledOnce();
    expect(router.push).not.toHaveBeenCalled();
  });
});
