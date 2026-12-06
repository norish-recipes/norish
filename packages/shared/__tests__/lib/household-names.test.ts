import { describe, expect, it } from "vitest";

import { HouseholdNameSchema, randomHouseholdName } from "@norish/shared/lib/household-names";

describe("randomHouseholdName", () => {
  it("is two capitalised words that a rename would accept", () => {
    for (let i = 0; i < 50; i++) {
      const name = randomHouseholdName();

      expect(name).toMatch(/^[A-Z][a-z]+ [A-Z][a-z]+$/);
      expect(HouseholdNameSchema.parse(name)).toBe(name);
    }
  });
});

describe("HouseholdNameSchema", () => {
  it("trims, and refuses an empty name or one over 50 characters", () => {
    expect(HouseholdNameSchema.parse("  The Burrow ")).toBe("The Burrow");
    expect(HouseholdNameSchema.safeParse("   ").success).toBe(false);
    expect(HouseholdNameSchema.safeParse("a".repeat(51)).success).toBe(false);
    expect(HouseholdNameSchema.safeParse("a".repeat(50)).success).toBe(true);
  });
});
