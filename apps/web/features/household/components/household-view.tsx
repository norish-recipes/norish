"use client";

import { useHousehold } from "@norish/shared-react/reader";

import HouseholdInfoCard from "./household-info-card";
import HouseholdSharesCards from "./household-shares-cards";
import JoinCodeCard from "./join-code-card";
import JoinHouseholdCard from "./join-household-card";
import MembersCard from "./members-card";

/** The page's three blocks; the skeleton lays its own out the same way. */
export const HOUSEHOLD_GRID = {
  page: "grid w-full grid-cols-1 items-start gap-6 lg:grid-cols-2 lg:grid-rows-[auto_1fr]",
  household: "flex min-w-0 flex-col gap-6 lg:col-start-1 lg:row-start-1",
  shares: "lg:col-start-2 lg:row-span-2 lg:row-start-1",
  joining: "flex min-w-0 flex-col gap-6 empty:hidden lg:col-start-1 lg:row-start-2",
} as const;

/** One column in the app's order: household, members, shares, join code. Wide, the shares move to
 * a second column beside the rest. */
export default function HouseholdView() {
  const { household } = useHousehold();
  // A household of one: just you, its join code, and a code to join another.
  const solo = household?.users.length === 1;

  return (
    <div className={HOUSEHOLD_GRID.page}>
      <div className={HOUSEHOLD_GRID.household}>
        <HouseholdInfoCard />
        {!solo && <MembersCard />}
      </div>
      <HouseholdSharesCards className={HOUSEHOLD_GRID.shares} />
      <div className={HOUSEHOLD_GRID.joining}>
        <JoinCodeCard />
        {solo && <JoinHouseholdCard />}
      </div>
    </div>
  );
}
