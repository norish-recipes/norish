import { claimsNameHouseholds } from "@norish/auth/household-name";
import { nameDefaultHouseholds } from "@norish/db/repositories/households";
import { randomHouseholdName } from "@norish/shared/lib/household-names";

/** Households still named "My household" take a random name; claim instances keep it, as a
 * claim finds a household by its name. */
export async function upgradeHouseholdNames(): Promise<number> {
  return claimsNameHouseholds() ? 0 : await nameDefaultHouseholds(randomHouseholdName);
}
