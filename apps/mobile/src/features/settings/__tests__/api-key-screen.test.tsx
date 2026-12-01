// @vitest-environment jsdom
import type { ReactNode } from "react";
import { render } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

type Header = {
  confirm?: { label: string; destructive?: boolean; onPress?: () => unknown };
  secondary?: { label: string; destructive?: boolean }[];
};

const state = vi.hoisted(() => ({
  header: {} as Header,
  keys: [] as unknown[],
  toggle: vi.fn(() => Promise.resolve(true)),
}));

vi.mock("@/components/card", () => ({
  Card: ({ children }: { children: ReactNode }) => children,
  CardRow: () => null,
}));
vi.mock("@/components/modal-header", () => ({
  destructiveAction: (label: string, onPress: () => void) => ({
    label,
    onPress,
    destructive: true,
  }),
}));
vi.mock("@/components/sheet", () => ({
  FitSheet: ({ children, ...header }: Header & { children: ReactNode }) => (
    (state.header = header),
    children
  ),
}));
vi.mock("@/hooks/use-close-when-gone", () => ({ useCloseWhenGone: () => {} }));
vi.mock("@/lib/i18n/use-text", () => ({ useText: () => (id: string) => id }));
vi.mock("@/lib/offline/offline-now", () => ({ isOfflineNow: () => false }));
vi.mock("react-intl", () => ({ useIntl: () => ({ formatDate: () => "" }) }));
vi.mock("expo-router", () => ({ useLocalSearchParams: () => ({ id: "k1" }) }));
vi.mock("@norish/shared-react/offline/react", () => ({
  useConnectivity: () => ({ isOffline: false }),
}));
vi.mock("@norish/shared-react/reader", () => ({
  useApiKeyMutations: () => ({ deleteApiKey: vi.fn(), toggleApiKey: state.toggle }),
  useProfileQuery: () => ({ apiKeys: state.keys, answered: true }),
}));
vi.mock("../hooks/use-confirmed-write", () => ({
  useDeleteAction: () => () => ({ kind: "delete", label: "", onPress: () => {} }),
}));

const { ApiKeyScreen } = await import("../screens/api-key-screen");

const key = (enabled: boolean) => ({
  id: "k1",
  name: "Shortcut",
  enabled,
  createdAt: "2026-11-24",
});

describe("an API key's panel", () => {
  it("puts a red Disable and the red bin straight in the header", async () => {
    state.keys = [key(true)];
    render(<ApiKeyScreen />);

    expect(state.header.confirm).toMatchObject({
      label: "settings.user.apiKeys.disableKey",
      destructive: true,
    });
    expect(state.header.secondary).toEqual([
      expect.objectContaining({ label: "settings.user.apiKeys.deleteKey", destructive: true }),
    ]);
    await state.header.confirm?.onPress?.();
    expect(state.toggle).toHaveBeenCalledWith("k1", false);
  });

  it("offers Enable as the plain header action on a disabled key", () => {
    state.keys = [key(false)];
    render(<ApiKeyScreen />);

    expect(state.header.confirm).toMatchObject({
      label: "settings.user.apiKeys.enableKey",
      destructive: false,
    });
  });
});
