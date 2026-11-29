"use client";

import { SettingsCardsSkeleton } from "@/components/settings/settings-skeleton";
import {
  ClipboardDocumentIcon,
  HomeIcon,
  ShareIcon,
  UserGroupIcon,
} from "@heroicons/react/24/outline";

import type { HouseholdShape } from "../household-shape";
import { HOUSEHOLD_GRID } from "./household-view";

const JOIN_CODE = { icon: ClipboardDocumentIcon, section: "household.joinCode", rows: 2 };

/** The cards every reader of a shape gets. A share list shows once it lists a household, which
 * the shape cannot tell, so only the admin's "Shared with" is drawn. */
export default function HouseholdSkeleton({ shape }: { shape: HouseholdShape }) {
  const solo = shape === "solo";

  return (
    <div className={HOUSEHOLD_GRID.page}>
      <div className={HOUSEHOLD_GRID.household}>
        <SettingsCardsSkeleton
          cards={
            solo
              ? [{ icon: HomeIcon, rows: 1 }]
              : [
                  // The household's name is its title.
                  { icon: HomeIcon, rows: 3 },
                  { icon: UserGroupIcon, section: "household.members", rows: 2 },
                ]
          }
        />
      </div>
      {shape === "member" ? null : (
        <>
          <div className={HOUSEHOLD_GRID.shares}>
            <SettingsCardsSkeleton
              cards={[
                { icon: ShareIcon, section: "household.shares.given", description: true, rows: 1 },
              ]}
            />
          </div>
          <div className={HOUSEHOLD_GRID.joining}>
            <SettingsCardsSkeleton
              cards={
                solo
                  ? [
                      JOIN_CODE,
                      {
                        icon: UserGroupIcon,
                        section: "household.join",
                        description: true,
                        rows: 2,
                      },
                    ]
                  : [JOIN_CODE]
              }
            />
          </div>
        </>
      )}
    </div>
  );
}
