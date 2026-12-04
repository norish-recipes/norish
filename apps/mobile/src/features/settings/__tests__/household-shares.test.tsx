// @vitest-environment jsdom
import type { ReactNode } from "react";
import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { HouseholdShares } from "../components/household-shares";

const state = vi.hoisted(() => ({ isRead: false, isLoading: true, isAdmin: false }));

vi.mock("react-native", async () => {
  const { createElement } = await import("react");

  return {
    View: ({ children, testID }: { children?: ReactNode; testID?: string }) =>
      createElement("div", { "data-testid": testID }, children),
  };
});
vi.mock("heroui-native", async () => {
  const { createElement } = await import("react");

  return { Skeleton: () => createElement("div", { "data-testid": "shares-skeleton" }) };
});
vi.mock("expo-router", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@/lib/i18n/use-text", () => ({ useText: () => (id: string) => id }));
vi.mock("@/components/household-mark", () => ({ HouseholdMark: () => null }));
vi.mock("../hooks/use-confirmed-write", () => ({ useConfirmedWrite: () => vi.fn() }));
vi.mock("../components/settings-group", async () => {
  const { createElement } = await import("react");

  return {
    SettingsGroup: ({ title, children }: { title: string; children: ReactNode }) =>
      createElement("div", { "data-testid": title }, children),
  };
});
vi.mock("../components/settings-row", () => ({ SettingsRow: () => null }));
vi.mock("../components/share-facts", () => ({ ShareTagPill: () => null }));
vi.mock("@norish/shared-react/reader", () => ({
  SHARE_SETTINGS: "share",
  householdShareEndCopy: () => ({ title: { key: "t" }, message: { key: "m" } }),
  shareText: () => ({ say: (message: { key: string }) => message.key, facts: () => "" }),
  useHousehold: () => ({ isAdmin: state.isAdmin }),
  useHouseholdShareMutations: () => ({ endShare: vi.fn() }),
  useHouseholdShares: () => ({
    given: [],
    received: [],
    isRead: state.isRead,
    isLoading: state.isLoading,
  }),
}));

describe("HouseholdShares", () => {
  beforeEach(() => {
    state.isRead = false;
    state.isLoading = true;
    state.isAdmin = false;
  });

  it("shows the skeleton while the read is out, then nothing where no household shares", () => {
    const { rerender } = render(<HouseholdShares />);

    expect(screen.getByTestId("shares-skeleton")).toBeTruthy();

    state.isRead = true;
    state.isLoading = false;
    rerender(<HouseholdShares />);

    expect(screen.queryByTestId("shares-skeleton")).toBeNull();
    expect(screen.queryByTestId("share.given.title")).toBeNull();
    expect(screen.queryByTestId("share.received.title")).toBeNull();
  });

  it("keeps the admin's list with no shares, for its Share row", () => {
    state.isRead = true;
    state.isLoading = false;
    state.isAdmin = true;
    render(<HouseholdShares />);

    expect(screen.getByTestId("share.given.title")).toBeTruthy();
    expect(screen.queryByTestId("share.received.title")).toBeNull();
  });
});
