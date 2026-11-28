// @vitest-environment jsdom
import type { ReactNode } from "react";
import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { HouseholdShares } from "../components/household-shares";

const state = vi.hoisted(() => ({ isRead: false, isLoading: true }));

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
vi.mock("@/components/section-label", () => ({
  SectionLabel: ({ children }: { children: ReactNode }) => children,
}));
vi.mock("@/components/empty-card", async () => {
  const { createElement } = await import("react");

  return {
    EmptyCard: ({ testID }: { testID: string }) => createElement("div", { "data-testid": testID }),
  };
});
vi.mock("../hooks/use-confirmed-write", () => ({ useConfirmedWrite: () => vi.fn() }));
vi.mock("../components/settings-group", () => ({
  SettingsGroup: ({ children }: { children: ReactNode }) => children,
}));
vi.mock("../components/settings-row", () => ({ SettingsRow: () => null }));
vi.mock("../components/share-facts", () => ({ ShareTagPill: () => null }));
vi.mock("@norish/shared-react/reader", () => ({
  SHARE_SETTINGS: "share",
  householdShareEndCopy: () => ({ title: { key: "t" }, message: { key: "m" } }),
  shareText: () => ({ say: (message: { key: string }) => message.key, facts: () => "" }),
  useHousehold: () => ({ isAdmin: false }),
  useHouseholdShareMutations: () => ({ endShare: vi.fn() }),
  useHouseholdShares: () => ({ given: [], received: [], ...state }),
}));

describe("HouseholdShares", () => {
  beforeEach(() => {
    state.isRead = false;
    state.isLoading = true;
  });

  it("shows no empty state until a read has answered with no shares", () => {
    const { rerender } = render(<HouseholdShares />);

    expect(screen.queryByTestId("settings-household-shares-given-empty")).toBeNull();
    expect(screen.queryByTestId("settings-household-shares-received-empty")).toBeNull();
    expect(screen.getByTestId("shares-skeleton")).toBeTruthy();

    state.isRead = true;
    state.isLoading = false;
    rerender(<HouseholdShares />);

    expect(screen.getByTestId("settings-household-shares-given-empty")).toBeTruthy();
    expect(screen.getByTestId("settings-household-shares-received-empty")).toBeTruthy();
  });
});
