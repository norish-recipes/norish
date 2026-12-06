/**
 * Mock for @norish/db/repositories/household-shares' share reads: the households sharing their
 * recipes with any reader (`sharingWith`) and those any household shares with (`sharedTo`).
 */
import { vi } from "vitest";

import type { SharingHousehold } from "@norish/db/repositories/household-shares";

export const sharingWith: SharingHousehold[] = [];
export const sharedTo: string[] = [];

export const getHouseholdsSharingWith = vi.fn(async () => [...sharingWith]);
export const getHouseholdsSharedTo = vi.fn(async () => [...sharedTo]);

export function resetHouseholdSharesMocks() {
  sharingWith.length = 0;
  sharedTo.length = 0;
}
