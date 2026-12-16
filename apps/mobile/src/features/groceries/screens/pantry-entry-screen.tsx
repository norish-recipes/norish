import React, { useEffect, useState } from "react";
import { closeSheet } from "@/lib/after-sheet";

import { EntryStep } from "../components/entry-step";
import { ScanEntry } from "../components/scan-step";
import { pantryEntry } from "../utils/pantry-add-requests";

/** A food's step over the Add sheet: typed, picked or a row's, or a scanned code's. Done hands it
 * to the list; only the Add sheet's Add saves. */
export function PantryEntryScreen() {
  const [request] = useState(pantryEntry.take);

  // A relaunch restores the route without the request that opened it.
  useEffect(() => {
    if (!request) closeSheet();
  }, [request]);

  if (!request) return null;

  return "scan" in request ? (
    <ScanEntry scanKey={request.scan} />
  ) : (
    <EntryStep detail={request.detail} step={request.step} onDone={request.finish} />
  );
}
