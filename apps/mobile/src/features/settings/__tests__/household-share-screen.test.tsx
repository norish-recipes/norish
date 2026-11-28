// @vitest-environment jsdom
import type { ReactNode } from "react";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  params: { id: "share-1", side: "given" },
  given: [] as Record<string, unknown>[],
  received: [] as Record<string, unknown>[],
  isAdmin: true,
  renewInvite: vi.fn(),
  back: vi.fn(),
}));

vi.mock("react-native", async () => {
  const { createElement } = await import("react");

  return {
    Text: ({ children }: { children?: ReactNode }) => createElement("span", null, children),
    View: ({ children }: { children?: ReactNode }) => createElement("div", null, children),
  };
});
vi.mock("@/components/card", () => ({ Card: ({ children }: { children: ReactNode }) => children }));
vi.mock("@/components/modal-header", () => ({
  destructiveAction: (label: string, onPress: () => void) => ({ label, onPress }),
}));
vi.mock("@/components/offline-capsule", () => ({ OfflineCapsule: () => null }));
vi.mock("@/components/section-label", () => ({
  SectionLabel: ({ children }: { children: ReactNode }) => children,
}));
vi.mock("@/components/sheet", async () => {
  const { createElement } = await import("react");

  return {
    FitSheet: ({
      children,
      confirm,
      secondary = [],
    }: {
      children: ReactNode;
      confirm?: { label: string; onPress?: () => void; disabled?: boolean };
      secondary?: { label: string; onPress: () => void }[];
    }) =>
      createElement(
        "div",
        null,
        confirm
          ? createElement(
              "button",
              {
                "data-testid": "header-confirm",
                disabled: confirm.disabled,
                onClick: confirm.onPress,
              },
              confirm.label
            )
          : null,
        ...secondary.map((action) =>
          createElement("button", { key: action.label, onClick: action.onPress }, action.label)
        ),
        children
      ),
  };
});
vi.mock("@/hooks/use-confirm", () => ({ useConfirm: () => vi.fn() }));
vi.mock("@/lib/i18n/use-text", () => ({ useText: () => (id: string) => id }));
vi.mock("@/lib/network/server-url", () => ({
  useServerUrl: () => (path: string) => `https://norish.test${path}`,
}));
vi.mock("expo-router", () => ({
  useLocalSearchParams: () => state.params,
  useRouter: () => ({ back: state.back }),
  useNavigation: () => ({ isFocused: () => true }),
}));
vi.mock("@norish/shared-react/offline/react", () => ({
  useConnectivity: () => ({ isOffline: false }),
}));
vi.mock("@norish/shared-react/reader", () => ({
  SHARE_SETTINGS: "settings.household.shares",
  householdShareEndCopy: () => ({ title: { key: "title" }, message: { key: "message" } }),
  useShareText: () => ({ say: (message: { key: string }) => message.key }),
  useHousehold: () => ({ isAdmin: state.isAdmin }),
  useHouseholdShares: () => ({ given: state.given, received: state.received, isRead: true }),
  useHouseholdShareMutations: () => ({
    renewInvite: state.renewInvite,
    changeShare: vi.fn(),
    extendShare: vi.fn(),
    endShare: vi.fn(),
    pending: {},
  }),
}));
vi.mock("../components/share-facts", () => ({
  CheckedWhat: () => null,
  DurationRow: ({ testID }: { testID: string }) => <div data-testid={testID} />,
  EndsRow: () => null,
  InviteFacts: () => null,
  WhatSwitches: () => <div data-testid="household-share-switches" />,
}));
vi.mock("../screens/household-share-new-screen", () => ({
  InviteLinkBody: ({ url }: { url: string }) => (
    <span data-testid="household-share-invite-url">{url}</span>
  ),
}));
vi.mock("../components/settings-group", () => ({
  SettingsGroup: ({ children }: { children?: ReactNode }) => children,
}));
vi.mock("../components/settings-row", () => ({
  SettingsRow: ({
    title,
    testID,
    onPress,
  }: {
    title: string;
    testID?: string;
    onPress?: () => void;
  }) => (
    <button data-testid={testID} type="button" onClick={onPress}>
      {title}
    </button>
  ),
}));

const { HouseholdShareScreen } = await import("../screens/household-share-screen");

const share = (overrides: Record<string, unknown>) => ({
  id: "share-1",
  version: 1,
  householdName: "Kind Pie",
  recipes: true,
  mealPlan: true,
  expiryPolicy: "1week",
  expiresAt: null,
  inviteExpiresAt: new Date(Date.now() + 3_600_000),
  acceptedAt: new Date(),
  createdAt: new Date(),
  status: "live",
  ...overrides,
});

const END = "settings.household.shares.endShare";

describe("a household share's sheet", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    state.params = { id: "share-1", side: "given" };
    state.isAdmin = true;
    state.given = [];
    state.received = [];
  });

  it("keeps a renewed invite's link on screen when the list reads its new version", async () => {
    state.given = [share({ acceptedAt: null, status: "invited", householdName: null })];
    state.renewInvite.mockResolvedValue({
      url: "/invite/fresh",
      share: { ...state.given[0], version: 2 },
    });
    const { rerender } = render(<HouseholdShareScreen />);

    await act(async () => fireEvent.click(screen.getByTestId("header-confirm")));
    state.given = [{ ...state.given[0], version: 2 }];
    rerender(<HouseholdShareScreen />);

    expect(screen.getByTestId("household-share-invite-url").textContent).toBe(
      "https://norish.test/invite/fresh"
    );
  });

  it("offers Extend only on an expired share", () => {
    state.given = [share({ status: "expired", expiresAt: new Date(Date.now() - 1000) })];
    const { rerender } = render(<HouseholdShareScreen />);

    expect(screen.getByTestId("header-confirm").textContent).toBe(
      "settings.household.shares.extend"
    );
    expect(screen.getByTestId("household-share-extend")).toBeTruthy();

    state.given = [share({ version: 2 })];
    rerender(<HouseholdShareScreen />);

    expect(screen.getByTestId("header-confirm").textContent).toBe("settings.household.shares.save");
    expect(screen.queryByTestId("household-share-extend")).toBeNull();
  });

  it("gives a member no actions on a share", () => {
    state.isAdmin = false;
    state.given = [share({ status: "expired", expiresAt: new Date(Date.now() - 1000) })];
    render(<HouseholdShareScreen />);

    expect(screen.queryByTestId("household-share-extend")).toBeNull();
    expect(screen.queryByTestId("household-share-switches")).toBeNull();
    expect(screen.queryByText(END)).toBeNull();
    expect(screen.getByTestId("header-confirm").textContent).toBe("common.actions.done");
  });

  it("writes out End share in the sheet for the admin", () => {
    state.params = { id: "share-1", side: "received" };
    state.received = [share({})];
    render(<HouseholdShareScreen />);

    expect(screen.getByTestId("household-share-end").textContent).toBe(END);
  });
});
