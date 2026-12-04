import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import "@testing-library/jest-dom";

import { fakeProcedure } from "@/__tests__/helpers/trpc-fake";
import HouseholdSharesCards from "@/features/household/components/household-shares-cards";

import type { HouseholdData } from "@norish/shared-react/reader";
import type { HouseholdShareDto } from "@norish/shared/contracts/dto/household-shares";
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
const HOUR = 3_600_000;

const share = (overrides: Partial<HouseholdShareDto>): HouseholdShareDto => ({
  id: "00000000-0000-4000-8000-000000000001",
  version: 1,
  householdName: "Kind Pie",
  recipes: false,
  mealPlan: true,
  expiryPolicy: "1week",
  expiresAt: null,
  inviteExpiresAt: new Date(Date.now() - HOUR),
  acceptedAt: new Date(Date.now() - 48 * HOUR),
  createdAt: new Date(Date.now() - 48 * HOUR),
  ...overrides,
});

let queryClient: ReturnType<typeof createTestQueryClient>;

/** The cards for `reader`, giving `given`, with that share's sheet open. */
function openShare(reader: typeof ADMIN, given: HouseholdShareDto) {
  const household: HouseholdData = {
    household: { id: "h1", name: "Snug Bowl", version: 1, users: [ADMIN, MEMBER], allergies: [] },
    currentUserId: reader.id,
    claimsNameHouseholds: false,
  };

  queryClient.setQueryData(fakeProcedure("households.get").queryKey(), household);
  queryClient.setQueryData(fakeProcedure("householdShares.list").queryKey(), {
    given: [given],
    received: [],
  });
  render(<HouseholdSharesCards className="" />, {
    wrapper: createTestWrapper(queryClient, fakePlatformAdapter()),
  });
  fireEvent.click(screen.getByTestId("household-share-given"));
}

const EXTEND = "settings.household.shares.extend";

describe("a given share's sheet", () => {
  beforeEach(() => {
    queryClient = createTestQueryClient();
  });

  it("offers Extend on an expired share", () => {
    openShare(ADMIN, share({ expiresAt: new Date(Date.now() - HOUR) }));

    expect(screen.getByRole("button", { name: EXTEND })).toBeInTheDocument();
  });

  it("offers no Extend on a live share", () => {
    openShare(ADMIN, share({ expiresAt: new Date(Date.now() + HOUR) }));

    expect(screen.getByTestId("household-share-save")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: EXTEND })).not.toBeInTheDocument();
  });

  it("gives a member no actions, even on an expired share", () => {
    openShare(MEMBER, share({ expiresAt: new Date(Date.now() - HOUR) }));

    expect(screen.getByRole("button", { name: "common.actions.done" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: EXTEND })).not.toBeInTheDocument();
    expect(screen.queryByTestId("household-share-end")).not.toBeInTheDocument();
    expect(screen.queryByTestId("household-share-save")).not.toBeInTheDocument();
    expect(screen.queryByTestId("household-share-create")).not.toBeInTheDocument();
  });
});
