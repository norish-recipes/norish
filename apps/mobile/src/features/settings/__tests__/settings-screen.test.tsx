// @vitest-environment jsdom
import type { ReactNode } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import "../../../../__tests__/mocks/content-setup";

const router = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn() }));
const place = vi.hoisted(() => ({ unfolded: false, pathname: "/settings", focused: true }));

vi.mock("expo-router", () => ({
  useRouter: () => router,
  usePathname: () => place.pathname,
  useIsFocused: () => place.focused,
}));
vi.mock("react-native-safe-area-context", () => ({}));
vi.mock("@/lib/window-layout", async () =>
  (await import("../../../../__tests__/mocks/window-layout")).windowAt(() =>
    place.unfolded ? [951, 669, 84] : [466, 678, 84]
  )
);
vi.mock("expo-application", () => ({ nativeBuildVersion: "1" }));
vi.mock("expo-constants", () => ({ default: { expoConfig: { version: "1" } } }));
vi.mock("@/hooks/use-change-server-address", () => ({ changeServerAddress: vi.fn() }));
vi.mock("@/hooks/use-confirmed-sign-out", () => ({ useConfirmedSignOut: () => vi.fn() }));
vi.mock("@/lib/i18n/mobile-i18n-context", () => ({
  useMobileLocaleSettings: () => ({ locale: "en", options: [] }),
}));
vi.mock("@/lib/network/host-of", () => ({ hostOf: (value: string) => value }));
vi.mock("@/lib/network/server-address", async () => {
  const { createContext } = await import("react");

  return { ServerAddressContext: createContext(null) };
});
vi.mock("@norish/shared-react/config", () => ({ useServerVersionQuery: () => null }));
vi.mock("@norish/shared-react/reader", () => ({
  useReader: () => ({ user: null }),
  useAllergiesQuery: () => ({ allergies: [] }),
  useHousehold: () => ({ household: { name: "Home" } }),
}));
vi.mock("../screens/profile-screen", () => ({
  ProfileScreen: () => <div data-testid="settings-profile-screen" />,
}));
vi.mock("../components/profile-card", () => ({ ProfileCard: () => null }));
vi.mock("../components/settings-page", () => ({
  SettingsPage: ({ children }: { children: ReactNode }) => children,
  SettingsPane: ({ children }: { children: ReactNode }) => children,
}));
vi.mock("../components/settings-group", () => ({
  SettingsGroup: ({ children }: { children: ReactNode }) => children,
}));
vi.mock("../components/settings-row", () => ({
  SettingsRow: ({ testID, onPress }: { testID: string; onPress?: () => void }) => (
    <button data-testid={testID} onClick={onPress} />
  ),
}));

const { SettingsScreen } = await import("../screens/settings-screen");

describe("Settings' rows", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    Object.assign(place, { unfolded: false, pathname: "/settings", focused: true });
  });

  it("opens Content", () => {
    render(<SettingsScreen />);
    fireEvent.click(screen.getByTestId("settings-root-content"));
    expect(router.push).toHaveBeenCalledWith("/settings/content");
  });

  it("swaps the page beside the unfolded list, and leaves the shown one", () => {
    Object.assign(place, { unfolded: true, pathname: "/settings/content" });
    render(<SettingsScreen pane />);
    fireEvent.click(screen.getByTestId("settings-root-tokens"));
    fireEvent.click(screen.getByTestId("settings-root-content"));
    expect(router.replace).toHaveBeenCalledExactlyOnceWith("/settings/tokens");
    expect(router.push).not.toHaveBeenCalled();
  });

  it("pushes a row's page while the list route is on top, so a tap never replaces it", () => {
    place.unfolded = true;
    render(<SettingsScreen pane />);
    fireEvent.click(screen.getByTestId("settings-root-tokens"));
    expect(router.push).toHaveBeenCalledExactlyOnceWith("/settings/tokens");
    expect(router.replace).not.toHaveBeenCalled();
  });

  it("pushes Profile over the list when Settings opens unfolded, so folding keeps the list under it", () => {
    place.unfolded = true;
    render(<SettingsScreen />);
    // Drawn here too: native holds the push until Settings has slid in.
    expect(screen.getByTestId("settings-profile-screen")).toBeDefined();
    expect(router.push).toHaveBeenCalledExactlyOnceWith("/settings/profile");
    expect(router.replace).not.toHaveBeenCalled();
  });

  it("stays under the page beside the unfolded list", () => {
    Object.assign(place, { unfolded: true, focused: false });
    render(<SettingsScreen />);
    expect(router.push).not.toHaveBeenCalled();
  });
});
