"use client";

import { useHousehold } from "@norish/shared-react/reader";

import HouseholdInfoCard from "./household-info-card";
import HouseholdSharesCards from "./household-shares-cards";
import JoinCodeCard from "./join-code-card";
import JoinHouseholdCard from "./join-household-card";
import MembersCard from "./members-card";

/** Two columns: the household, its members and join code; then what it shares and receives. */
export default function HouseholdView() {
  const { household } = useHousehold();
  // A household of one: just you, its join code, and a code to join another.
  const solo = household?.users.length === 1;

  return (
    <div className="grid w-full grid-cols-1 items-start gap-6 lg:grid-cols-2">
      <div className="flex min-w-0 flex-col gap-6">
        <HouseholdInfoCard />
        {!solo && <MembersCard />}
        <JoinCodeCard />
        {solo && <JoinHouseholdCard />}
      </div>
      <div className="flex min-w-0 flex-col gap-6">
        <HouseholdSharesCards />
      </div>
    </div>
  );
}
