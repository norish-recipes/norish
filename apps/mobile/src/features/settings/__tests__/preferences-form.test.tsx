// @vitest-environment jsdom
import type { ReactNode } from "react";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

type Children = { children?: ReactNode };

vi.mock("expo-haptics", () => ({}));
vi.mock("react-native", () => ({
  Platform: { OS: "ios" },
  AppState: { addEventListener: () => ({ remove: () => {} }) },
}));
const model = vi.hoisted(() => ({ state: null as string | null }));

vi.mock("@/hooks/use-on-device-model", () => ({ useOnDeviceModel: () => model.state }));
vi.mock("@/components/checkmark", () => ({ Checkmark: () => null }));
vi.mock("@/lib/i18n/use-text", () => ({ useText: () => (id: string) => id }));
vi.mock("@/lib/i18n/mobile-i18n-context", () => ({
  useMobileLocaleSettings: () => ({ locale: "en", options: [], setLocale: vi.fn() }),
}));
vi.mock("../components/settings-group", () => ({
  SettingsGroup: ({ children }: Children) => <div>{children}</div>,
}));
vi.mock("../components/choice-row", () => ({
  ChoiceRow: ({ testID }: { testID: string }) => <i data-testid={testID} />,
}));
vi.mock("../components/settings-row", () => ({
  SettingsRow: ({ testID }: { testID: string }) => <i data-testid={testID} />,
}));
vi.mock("@norish/shared-react/config", () => ({
  useTimersEnabledQuery: () => ({ globalEnabled: true }),
}));
vi.mock("@norish/shared-react/reader", async (importActual) => ({
  ...(await importActual<object>()),
  useDevicePreference: () => ["always", vi.fn()],
  usePermissions: () => false,
  usePreferencesMutation: () => ({ updatePreferences: vi.fn(), isUpdatingPreferences: false }),
  useProfileQuery: () => ({ user: null }),
}));

const { HIDDEN_ITEMS } = await import("@norish/shared-react/reader");
const { PreferencesForm } = await import("../components/preferences-form");

describe("Preferences", () => {
  afterEach(cleanup);

  it("offers every Hidden Item and the recipe page colour", () => {
    render(<PreferencesForm />);

    const hidden = screen
      .getAllByTestId(/^settings-preferences-hidden-/)
      .map((row) => row.dataset.testid?.slice("settings-preferences-hidden-".length));

    expect(screen.getByTestId("settings-preferences-expiry")).toBeTruthy();
    expect(hidden).toEqual([...HIDDEN_ITEMS]);
    expect(screen.getByTestId("settings-preferences-page-color")).toBeTruthy();
  });

  it.each([
    ["ready", true],
    ["off", true],
    ["downloading", true],
    ["language", false],
    ["elsewhere", false],
    [null, false],
  ])("offers the on-device AI switch where the model stands %s: %s", (state, shown) => {
    model.state = state;
    render(<PreferencesForm />);
    expect(screen.queryByTestId("settings-preferences-on-device-model") !== null).toBe(shown);
  });
});
