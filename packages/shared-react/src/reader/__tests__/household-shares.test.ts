import { describe, expect, it } from "vitest";

import { householdShareStatus } from "@norish/shared/lib/household-shares";

import type { HouseholdShareView } from "../use-household-shares";
import {
  householdShareEndCopy,
  householdShareFacts,
  householdShareTag,
  shareInviteAcceptance,
} from "../use-household-shares";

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
      { key: "common.household.shares.what.recipes" },
      { key: "common.household.shares.what.mealPlan" },
      { key: "common.household.shares.until", values: { date: until.getTime() } },
    ]);
    expect(householdShareFacts(share({ recipes: false }))).toEqual([
      { key: "common.household.shares.what.mealPlan" },
      { key: "common.household.shares.durations.forever" },
    ]);
  });

  it("shows an invite's policy and hours left, and an expired share's tag", () => {
    const invited = share({ acceptedAt: null, mealPlan: false });

    expect(householdShareFacts(invited)).toEqual([
      { key: "common.household.shares.what.recipes" },
      { key: "common.household.shares.durations.1week" },
    ]);
    expect(householdShareTag(invited, now)).toEqual({
      key: "common.household.shares.hoursLeft",
      values: { hours: 21 },
      expired: false,
    });
    expect(householdShareTag(share({ expiresAt: new Date(now - 1) }), now)).toEqual({
      key: "common.household.shares.expired",
      expired: true,
    });
    expect(householdShareTag(share({}), now)).toBeNull();
  });
});

describe("an invite's time left", () => {
  const hoursLeft = (left: number) =>
    householdShareTag(share({ acceptedAt: null, inviteExpiresAt: new Date(now + left) }), now)
      ?.values?.hours;

  it("never reads more than the 24 hours an invite works, on a clock read to the minute", () => {
    expect(hoursLeft(24 * hour)).toBe(24);
    expect(hoursLeft(24 * hour - 1000)).toBe(24);
    // The clock is floored to the minute, so a fresh invite reads up to a minute more.
    expect(hoursLeft(24 * hour + 59_000)).toBe(24);
  });

  it("reads one hour under an hour", () => {
    expect(hoursLeft(59 * 60_000)).toBe(1);
    expect(hoursLeft(60_000)).toBe(1);
  });
});

describe("an invite's acceptance", () => {
  const open = {
    state: "open" as const,
    sharingHouseholdName: "Snug Bowl",
    receivingHouseholdName: "Kind Pie",
    recipes: true,
    mealPlan: false,
    expiryPolicy: "1week" as const,
  };

  it("lets only the reader's admin accept, and tells anyone else who to ask", () => {
    expect(shareInviteAcceptance({ ...open, adminName: null })).toEqual({
      canAccept: true,
      onlyAdmin: null,
    });
    expect(shareInviteAcceptance({ ...open, adminName: "Ada" })).toEqual({
      canAccept: false,
      onlyAdmin: { key: "settings.household.shares.invite.onlyAdmin", values: { name: "Ada" } },
    });
    expect(shareInviteAcceptance({ ...open, adminName: "" }).onlyAdmin).toEqual({
      key: "settings.household.shares.invite.onlyAdminUnnamed",
    });
    expect(shareInviteAcceptance(undefined).canAccept).toBe(false);
    expect(shareInviteAcceptance({ state: "refused", refusal: "used" }).canAccept).toBe(false);
  });
});

describe("ending a share", () => {
  it("words an invite apart from a share given or received", () => {
    expect(householdShareEndCopy(share({ acceptedAt: null }), "given").title.key).toBe(
      "settings.household.shares.endModal.inviteTitle"
    );
    expect(householdShareEndCopy(share({}), "received")).toEqual({
      title: {
        key: "settings.household.shares.endModal.receivedTitle",
        values: { name: "The Smiths" },
      },
      message: { key: "settings.household.shares.endModal.receivedMessage" },
    });
  });
});
