import { NEW_HOUSEHOLD_NAME } from "@norish/db/repositories/households";
import { randomHouseholdName } from "@norish/shared/lib/household-names";

import { getCachedOIDCClaimConfig } from "./provider-cache";

/** Sign-in claims place people in households by name, so they own every household's name. */
export const claimsNameHouseholds = (): boolean => getCachedOIDCClaimConfig()?.enabled === true;

/** A new household's name: random, or the default a claim never matches on a claim instance. */
export const newHouseholdName = (): string =>
  claimsNameHouseholds() ? NEW_HOUSEHOLD_NAME : randomHouseholdName();
