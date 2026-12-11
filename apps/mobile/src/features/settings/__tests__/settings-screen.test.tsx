// @vitest-environment jsdom
import type { ReactNode } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import "../../../../__tests__/mocks/content-setup";

const router = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn() }));
const place = vi.hoisted(() => ({ unfolded: false, pathname: "/settings" }));

vi.mock("expo-router", () => ({
  useRouter: () => router,
  usePathname: () => place.pathname,
  Redirect: ({ href }: { href: string }) => <a data-testid="redirect" href={href} />,
}));
vi.mock("@/lib/window-layout", () => ({ useWindowLayout: () => ({ unfolded: place.unfolded }) }));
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
vi.mock("../components/profile-card", () => ({ ProfileCard: () => null }));
vi.mock("../components/settings-page", () => ({
  SettingsPage: ({ children }: { children: ReactNode }) => children,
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
    Object.assign(place, { unfolded: false, pathname: "/settings" });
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

  it("opens Profile beside the list when Settings opens unfolded", () => {
    place.unfolded = true;
    render(<SettingsScreen />);
    expect(screen.getByTestId("redirect").getAttribute("href")).toBe("/settings/profile");
  });
});
