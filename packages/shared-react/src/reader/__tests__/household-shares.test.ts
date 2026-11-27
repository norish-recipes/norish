import { describe, expect, it } from "vitest";

import { householdShareStatus } from "@norish/shared/lib/household-shares";

import type { HouseholdShareView } from "../use-household-shares";
import { householdShareFacts, householdShareTag } from "../use-household-shares";

const now = Date.UTC(2026, 10, 28, 12);
const hour = 3_600_000;

const share = (overrides: Partial<HouseholdShareView>): HouseholdShareView => {
  const base = {
    id: "00000000-0000-4000-8000-000000000001",
    version: 1,
    householdName: "The Smiths",
    recipes: true,
    mealPlan: true,
    expiryPolicy: "1week" as const,
    expiresAt: null,
    inviteExpiresAt: new Date(now + 21 * hour),
    acceptedAt: new Date(now - hour),
    createdAt: new Date(now - 2 * hour),
    ...overrides,
  };

  return { ...base, status: householdShareStatus(base, now) };
};

describe("household share status", () => {
  it("is live while accepted and not past its expiry, expired after", () => {
    expect(share({ expiresAt: new Date(now + 1) }).status).toBe("live");
    expect(share({ expiresAt: new Date(now) }).status).toBe("expired");
    expect(share({}).status).toBe("live");
  });

  it("is an invite until accepted, whose link stops at its own expiry", () => {
    expect(share({ acceptedAt: null }).status).toBe("invited");
    expect(share({ acceptedAt: null, inviteExpiresAt: new Date(now) }).status).toBe(
      "inviteExpired"
    );
  });
});

describe("a share's row", () => {
  it("lists what it opens, then until when", () => {
    const until = new Date(now + 5 * 24 * hour);

    expect(householdShareFacts(share({ expiresAt: until }))).toEqual([
      { key: "settings.household.shares.what.recipes" },
      { key: "settings.household.shares.what.mealPlan" },
      { key: "settings.household.shares.until", values: { date: until.getTime() } },
    ]);
    expect(householdShareFacts(share({ recipes: false }))).toEqual([
      { key: "settings.household.shares.what.mealPlan" },
      { key: "settings.household.shares.durations.forever" },
    ]);
  });

  it("shows an invite's policy and hours left, and an expired share's tag", () => {
    const invited = share({ acceptedAt: null, mealPlan: false });

    expect(householdShareFacts(invited)).toEqual([
      { key: "settings.household.shares.what.recipes" },
      { key: "settings.household.shares.durations.1week" },
    ]);
    expect(householdShareTag(invited, now)).toEqual({
      key: "settings.household.shares.hoursLeft",
      values: { hours: 21 },
    });
    expect(householdShareTag(share({ expiresAt: new Date(now - 1) }), now)).toEqual({
      key: "settings.household.shares.expired",
    });
    expect(householdShareTag(share({}), now)).toBeNull();
  });
});
