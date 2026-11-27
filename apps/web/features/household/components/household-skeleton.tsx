"use client";

import { SettingsCardsSkeleton } from "@/components/settings/settings-skeleton";
import {
  ClipboardDocumentIcon,
  HomeIcon,
  InboxArrowDownIcon,
  ShareIcon,
  UserGroupIcon,
} from "@heroicons/react/24/outline";

import type { HouseholdShape } from "../household-shape";

/** The household page's right column: what it shares and what is shared with it. */
const SHARE_CARDS = [
  { icon: ShareIcon, section: "household.shares.given", description: true, rows: 1 },
  { icon: InboxArrowDownIcon, section: "household.shares.received", description: true, rows: 1 },
];

export default function HouseholdSkeleton({ shape }: { shape: HouseholdShape }) {
  return (
    <div className="grid w-full grid-cols-1 items-start gap-6 lg:grid-cols-2">
      <HouseholdColumnSkeleton shape={shape} />
      <SettingsCardsSkeleton cards={SHARE_CARDS} />
    </div>
  );
}

function HouseholdColumnSkeleton({ shape }: { shape: HouseholdShape }) {
  if (shape === "solo") {
    return (
      <SettingsCardsSkeleton
        cards={[
          { icon: HomeIcon, rows: 1 },
          { icon: ClipboardDocumentIcon, section: "household.joinCode", rows: 2 },
          { icon: UserGroupIcon, section: "household.join", description: true, rows: 2 },
        ]}
      />
    );
  }

  return (
    <SettingsCardsSkeleton
      cards={[
        // The household's name is its title.
        { icon: HomeIcon, rows: 3 },
        { icon: UserGroupIcon, section: "household.members", rows: 2 },
        ...(shape === "admin"
          ? [{ icon: ClipboardDocumentIcon, section: "household.joinCode", rows: 2 }]
          : []),
      ]}
    />
  );
}
