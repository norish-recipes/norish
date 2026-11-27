// @vitest-environment node
/** Households still named "My household" take a random name, except where claims name them. */
import { beforeEach, describe, expect, it, vi } from "vitest";

import { upgradeHouseholdNames } from "@norish/api/startup/upgrades/before-0-28-household-names";

const mocks = vi.hoisted(() => ({
  claimsNameHouseholds: vi.fn(),
  nameDefaultHouseholds: vi.fn(async () => 2),
}));

vi.mock("@norish/auth/household-name", () => ({
  claimsNameHouseholds: mocks.claimsNameHouseholds,
}));
vi.mock("@norish/db/repositories/households", () => ({
  nameDefaultHouseholds: mocks.nameDefaultHouseholds,
}));

describe("upgradeHouseholdNames", () => {
  beforeEach(() => vi.clearAllMocks());

  it("names the default households", async () => {
    mocks.claimsNameHouseholds.mockReturnValue(false);

    expect(await upgradeHouseholdNames()).toBe(2);
    expect(mocks.nameDefaultHouseholds).toHaveBeenCalledOnce();
  });

  it("leaves them alone on a claim instance", async () => {
    mocks.claimsNameHouseholds.mockReturnValue(true);

    expect(await upgradeHouseholdNames()).toBe(0);
    expect(mocks.nameDefaultHouseholds).not.toHaveBeenCalled();
  });
});
