// @vitest-environment jsdom
import type { ComponentProps, ReactNode } from "react";
import React from "react";
import { MobilePlatformProvider } from "@/lib/platform/platform-provider";
import { useMarkSheetOpen } from "@/lib/tab-bar-visibility";
import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { usePlatform } from "@norish/shared-react/platform";

const router = vi.hoisted(() => ({
  back: vi.fn(),
  push: vi.fn(),
  replace: vi.fn(),
  canGoBack: () => true,
}));

vi.mock("expo-router", () => ({
  router,
  useRouter: () => router,
  useRootNavigationState: () => ({ key: "root" }),
  useIsFocused: () => true,
  useNavigation: () => ({ addListener: () => () => {} }),
}));
vi.mock("react-native", () => ({ AccessibilityInfo: {}, Platform: { OS: "ios" } }));
vi.mock("heroui-native", () => ({ useToast: () => ({ toast: {} }) }));
vi.mock("react-intl", () => ({ useIntl: () => ({ formatMessage: () => "" }) }));
vi.mock("@/lib/platform/app-toast", () => ({ AppToast: () => null }));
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
const toRecipe = () =>
  renderHook(() => usePlatform().navigation, { wrapper }).result.current.toRecipe("b");
const page = { pathname: "/recipe/[id]", params: { id: "b" } };

describe("the recipe a toast opens", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    router.back.mockReset();
    router.push.mockReset();
  });
  afterEach(() => vi.useRealTimers());

  it("opens at once with no sheet open", () => {
    toRecipe();

    expect(router.back).not.toHaveBeenCalled();
    expect(router.push).toHaveBeenCalledWith(page);
  });

  it("closes every open sheet first, a sheet over a sheet too", async () => {
    const sheets = [1, 2].map(() => renderHook(() => useMarkSheetOpen()));

    router.back.mockImplementation(() => sheets.pop()?.unmount());
    toRecipe();
    expect(router.push).not.toHaveBeenCalled();

    await act(() => vi.runAllTimersAsync());
    expect(router.back).toHaveBeenCalledTimes(2);
    expect(router.push).toHaveBeenCalledExactlyOnceWith(page);
  });
});
