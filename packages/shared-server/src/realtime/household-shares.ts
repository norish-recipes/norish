import type { HouseholdShareRow } from "@norish/db/repositories/household-shares";
import type { HouseholdShareEventDto } from "@norish/shared/contracts/dto/household-shares";
import { shareAudiences } from "@norish/shared-server/realtime/audience";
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

/** Tells each household these households share recipes with that what it views through them
 * changed; no content travels, so each rereads its shared recipes and cookbooks. */
export async function announceSharedViewChanged(sharingHouseholdIds: string[]): Promise<void> {
  const audiences = await Promise.all(sharingHouseholdIds.map(shareAudiences));
  const receivers = new Set(audiences.flat().map((audience) => audience.householdId));

  for (const householdId of receivers) {
    await households.publish("sharedViewChanged", { householdId }, { householdId });
  }
}
