// @vitest-environment jsdom
import type { ReactNode } from "react";
import { usePantryNotifications } from "@/features/groceries/hooks/use-pantry-notifications";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { IntlProvider } from "react-intl";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { DevicePreferencesUpdate } from "@norish/shared/contracts/zod/device-preferences";
import {
  DEVICE_PREFERENCE_DEFAULTS,
  deviceBlocks,
} from "@norish/shared/contracts/zod/device-preferences";

import { fakeServer } from "../../../../__tests__/mocks/fake-server";

const pending = vi.hoisted(() => new Map<string, { identifier: string }>());
const platform = vi.hoisted(() => ({ supported: true }));

vi.mock("@/lib/preferences/pantry-notifications", () => ({
  get supportsPantryNotifications() {
    return platform.supported;
  },
}));

vi.mock("expo-haptics", () => ({ impactAsync: vi.fn(), ImpactFeedbackStyle: {} }));
vi.mock("react-native", () => ({
  Platform: { OS: "ios", isPad: false },
  AppState: { addEventListener: () => ({ remove: () => {} }) },
  View: ({ children }: { children?: ReactNode }) => <div>{children}</div>,
  Pressable: ({
    accessibilityLabel,
    accessibilityState,
    children,
    onPress,
  }: {
    accessibilityLabel: string;
    accessibilityState: { checked: boolean };
    children?: ReactNode;
    onPress: () => void;
  }) => (
    <button
      aria-checked={accessibilityState.checked}
      aria-label={accessibilityLabel}
      role="switch"
      onClick={onPress}
    >
      {children}
    </button>
  ),
}));
vi.mock("expo-notifications", () => ({
  SchedulableTriggerInputTypes: { DATE: "date" },
  getPermissionsAsync: async () => ({ granted: true }),
  getPresentedNotificationsAsync: async () => [],
  getAllScheduledNotificationsAsync: async () => [...pending.values()],
  cancelScheduledNotificationAsync: async (id: string) => void pending.delete(id),
  scheduleNotificationAsync: async (item: { identifier: string }) =>
    void pending.set(item.identifier, item),
}));
vi.mock("@/components/checkmark", () => ({ Checkmark: () => null }));
vi.mock("@/lib/offline/offline-now", () => ({ isOfflineNow: () => false }));
vi.mock("@/lib/i18n/mobile-i18n-context", () => ({
  useMobileLocaleSettings: () => ({ locale: "en", options: [], setLocale: vi.fn() }),
}));
vi.mock("../components/settings-group", () => ({
  SettingsGroup: ({ children }: { children?: ReactNode }) => <div>{children}</div>,
}));
vi.mock("../components/choice-row", () => ({ ChoiceRow: () => null }));
vi.mock("../components/settings-row", () => ({
  SettingsRow: ({ trailing }: { trailing?: ReactNode }) => <div>{trailing}</div>,
}));

const { PreferencesForm } = await import("../components/preferences-form");

function SignedIn() {
  usePantryNotifications();

  return <PreferencesForm />;
}

describe("the Pantry notifications' switch", () => {
  afterEach(() => {
    cleanup();
    platform.supported = true;
  });

  it("is not shown where the app sends none", () => {
    platform.supported = false;
    const { Providers } = fakeServer({});

    render(
      <Providers>
        <IntlProvider locale="en" onError={() => {}}>
          <PreferencesForm />
        </IntlProvider>
      </Providers>
    );
    expect(
      screen.queryByRole("switch", { name: "groceries.pantry.expiryNotifications" })
    ).toBeNull();
  });

  it("is on by default, and off it stores the choice and cancels the notifications", async () => {
    let phone = DEVICE_PREFERENCE_DEFAULTS;
    const write = vi.fn((input: unknown) => {
      phone = { ...phone, ...(input as { preferences: DevicePreferencesUpdate }).preferences };

      return { success: true };
    });
    const milk = { id: "milk", name: "milk", localeNames: {}, expiryDate: "2099-12-18" };
    const { Providers } = fakeServer({
      "households.get": () => ({ household: { id: "h", users: [] }, currentUserId: "u" }),
      "pantry.entries": () => [milk],
      "user.getDevicePreferences": () => deviceBlocks({ phone }),
      "user.setDevicePreferences": write,
    });

    render(
      <Providers>
        <IntlProvider locale="en" onError={() => {}}>
          <SignedIn />
        </IntlProvider>
      </Providers>
    );
    const toggle = screen.getByRole("switch", { name: "groceries.pantry.expiryNotifications" });

    expect(toggle.getAttribute("aria-checked")).toBe("true");
    await waitFor(() => expect(pending.size).toBe(1));

    fireEvent.click(toggle);
    await waitFor(() => expect(toggle.getAttribute("aria-checked")).toBe("false"));
    await waitFor(() => expect(pending.size).toBe(0));
    expect(write).toHaveBeenCalledExactlyOnceWith({
      kind: "phone",
      preferences: { pantryExpiryNotifications: false },
    });

    fireEvent.click(toggle);
    await waitFor(() => expect(pending.size).toBe(1));
    expect(phone.pantryExpiryNotifications).toBe(true);
  });
});
