import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import "@testing-library/jest-dom";

import type { HouseholdShape } from "@/features/household/household-shape";
import { fakeProcedure } from "@/__tests__/helpers/trpc-fake";
import { HouseholdScreen } from "@/features/household/household-screen";

import type { HouseholdData } from "@norish/shared-react/reader";
import {
  createTestQueryClient,
  createTestWrapper,
  fakePlatformAdapter,
} from "@norish/shared-react/platform/testing";

vi.mock("@norish/shared-react/trpc", async () =>
  (await import("@/__tests__/helpers/trpc-fake")).mockTRPC()
);
vi.mock("next-intl", () => ({
  useTranslations: (namespace?: string) => (key: string) =>
    namespace ? `${namespace}.${key}` : key,
  useFormatter: () => ({ dateTime: (date: Date) => date.toISOString() }),
}));

const ADMIN = { id: "ada", name: "Ada", isAdmin: true, version: 1 };
const MEMBER = { id: "bob", name: "Bob", isAdmin: false, version: 1 };

let queryClient: ReturnType<typeof createTestQueryClient>;

/** The screen over a cache holding `data`, or over a household read still pending. */
function renderScreen(shape: HouseholdShape, data?: HouseholdData) {
  if (data) queryClient.setQueryData(fakeProcedure("households.get").queryKey(), data);

  return render(<HouseholdScreen shape={shape} />, {
    wrapper: createTestWrapper(queryClient, fakePlatformAdapter()),
  });
}

describe("HouseholdScreen", () => {
  beforeEach(() => {
    queryClient = createTestQueryClient();
  });

  it("shows a household of one as just you, with its join code and a way to join another", () => {
    renderScreen("solo", {
      household: {
        id: "h1",
        name: "My household",
        version: 1,
        users: [ADMIN],
        allergies: [],
        joinCode: "424242",
        joinCodeExpiresAt: new Date(Date.now() + 10 * 60 * 1000),
      },
      currentUserId: ADMIN.id,
      claimsNameHouseholds: false,
    });

    expect(screen.getByText("My household")).toBeInTheDocument();
    expect(screen.getByText("settings.household.info.justYou")).toBeInTheDocument();
    expect(screen.getByDisplayValue("424242")).toBeInTheDocument();
    expect(screen.getByText("settings.household.join.title")).toBeInTheDocument();
    expect(screen.queryByText("settings.household.members.title")).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "settings.household.info.leaveButton" })
    ).not.toBeInTheDocument();
  });

  it("shows an admin the household, its members and the join code", () => {
    renderScreen("admin", {
      household: {
        id: "h1",
        name: "The Burrow",
        version: 1,
        users: [ADMIN, MEMBER],
        allergies: [],
        joinCode: "424242",
        joinCodeExpiresAt: new Date(Date.now() + 10 * 60 * 1000),
      },
      currentUserId: ADMIN.id,
      claimsNameHouseholds: false,
    });

    expect(screen.getByText("The Burrow")).toBeInTheDocument();
    expect(screen.getByText("Ada")).toBeInTheDocument();
    expect(screen.getByText("Bob")).toBeInTheDocument();
    expect(screen.getByDisplayValue("424242")).toBeInTheDocument();
  });

  it("shows a member the household and its members without a join code", () => {
    renderScreen("member", {
      household: {
        id: "h1",
        name: "The Burrow",
        version: 1,
        users: [ADMIN, MEMBER],
        allergies: [],
      },
      currentUserId: MEMBER.id,
      claimsNameHouseholds: false,
    });

    expect(screen.getByText("The Burrow")).toBeInTheDocument();
    expect(screen.getByText("Ada")).toBeInTheDocument();
    expect(screen.getByText("Bob")).toBeInTheDocument();
    expect(screen.queryByText("settings.household.joinCode.title")).not.toBeInTheDocument();
    expect(screen.queryByTestId("household-name-input")).not.toBeInTheDocument();
  });

  it("lets the admin rename the household, but not on a claim instance", () => {
    const household = {
      id: "h1",
      name: "The Burrow",
      version: 1,
      users: [ADMIN, MEMBER],
      allergies: [],
      joinCode: "424242",
      joinCodeExpiresAt: new Date(Date.now() + 10 * 60 * 1000),
    };
    const { unmount } = renderScreen("admin", {
      household,
      currentUserId: ADMIN.id,
      claimsNameHouseholds: false,
    });

    expect(screen.getByTestId("household-name-input")).toHaveValue("The Burrow");
    unmount();
    queryClient = createTestQueryClient();
    renderScreen("admin", { household, currentUserId: ADMIN.id, claimsNameHouseholds: true });

    expect(screen.queryByTestId("household-name-input")).not.toBeInTheDocument();
  });

  it("lists the shares given and received, with Share for the admin only", () => {
    const share = {
      version: 1,
      recipes: true,
      mealPlan: false,
      expiryPolicy: "forever" as const,
      expiresAt: null,
      inviteExpiresAt: new Date(Date.now() + 3_600_000),
      createdAt: new Date(),
    };
    const household = {
      id: "h1",
      name: "The Burrow",
      version: 1,
      users: [ADMIN, MEMBER],
      allergies: [],
    };

    queryClient.setQueryData(fakeProcedure("householdShares.list").queryKey(), {
      given: [{ ...share, id: "s1", householdName: "Oma & Opa", acceptedAt: new Date() }],
      received: [{ ...share, id: "s2", householdName: "The Smiths", acceptedAt: new Date() }],
    });
    const { unmount } = renderScreen("member", {
      household,
      currentUserId: MEMBER.id,
      claimsNameHouseholds: false,
    });

    expect(screen.getByText("Oma & Opa")).toBeInTheDocument();
    expect(screen.getByText("The Smiths")).toBeInTheDocument();
    expect(screen.queryByTestId("household-share-create")).not.toBeInTheDocument();
    unmount();
    renderScreen("admin", { household, currentUserId: ADMIN.id, claimsNameHouseholds: false });

    expect(screen.getByTestId("household-share-create")).toBeInTheDocument();
  });

  it("hides a share list no household is on, keeping the admin's for its Share button", () => {
    const household = {
      id: "h1",
      name: "The Burrow",
      version: 1,
      users: [ADMIN, MEMBER],
      allergies: [],
    };

    queryClient.setQueryData(fakeProcedure("householdShares.list").queryKey(), {
      given: [],
      received: [],
    });
    const { unmount } = renderScreen("member", {
      household,
      currentUserId: MEMBER.id,
      claimsNameHouseholds: false,
    });

    expect(screen.queryByText("settings.household.shares.given.title")).not.toBeInTheDocument();
    expect(screen.queryByText("settings.household.shares.received.title")).not.toBeInTheDocument();
    unmount();
    renderScreen("admin", { household, currentUserId: ADMIN.id, claimsNameHouseholds: false });

    expect(screen.getByText("settings.household.shares.given.title")).toBeInTheDocument();
    expect(screen.getByText("settings.household.shares.given.empty")).toBeInTheDocument();
    expect(screen.queryByText("settings.household.shares.received.title")).not.toBeInTheDocument();
  });

  it("orders the page as the app does: household, members, shares, join code", () => {
    renderScreen("admin", {
      household: {
        id: "h1",
        name: "The Burrow",
        version: 1,
        users: [ADMIN, MEMBER],
        allergies: [],
        joinCode: "424242",
        joinCodeExpiresAt: new Date(Date.now() + 10 * 60 * 1000),
      },
      currentUserId: ADMIN.id,
      claimsNameHouseholds: false,
    });
    const titles = ["members", "shares.given", "joinCode"].map((section) =>
      screen.getByText(`settings.household.${section}.title`)
    );

    expect(titles[0]!.compareDocumentPosition(titles[1]!)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    expect(titles[1]!.compareDocumentPosition(titles[2]!)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  });

  it("draws the tab's skeleton while the household read is pending", () => {
    const { container } = renderScreen("admin");

    expect(screen.getByText("settings.household.members.title")).toBeInTheDocument();
    expect(screen.getByText("settings.household.joinCode.title")).toBeInTheDocument();
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
    expect(container.querySelector(".skeleton")).toBeInTheDocument();
  });
});
