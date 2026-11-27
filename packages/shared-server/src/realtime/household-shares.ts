import type { HouseholdShareRow } from "@norish/db/repositories/household-shares";
import type { HouseholdShareEventDto } from "@norish/shared/contracts/dto/household-shares";
import { households } from "@norish/shared-server/realtime/households";

/** Tells both households of a share that it changed, each on its own channel; no token travels. */
export async function announceHouseholdShare(
  share: Pick<HouseholdShareRow, "id" | "sharingHouseholdId" | "receivingHouseholdId">,
  kind: HouseholdShareEventDto["kind"],
  { except }: { except?: string } = {}
): Promise<void> {
  const sides = [share.sharingHouseholdId, share.receivingHouseholdId].filter(
    (id): id is string => id !== null && id !== except
  );

  for (const householdId of sides) {
    await households.publish(
      "shareChanged",
      { householdId, shareId: share.id, kind },
      { householdId }
    );
  }
}
