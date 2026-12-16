import React, { useEffect, useState } from "react";
import { closeSheet } from "@/lib/after-sheet";
import { useQueryClient } from "@tanstack/react-query";

import { mayRestore } from "@norish/shared-react/offline";
import { useHousehold } from "@norish/shared-react/reader";

import { EntryStep } from "../components/entry-step";
import { RowForm, ScanEntry } from "../components/scan-step";
import { pantryEntry } from "../utils/pantry-add-requests";

/** A food's step over the Add sheet: typed or picked, a row's with Change, or a scanned code's.
 * Done hands it to the list; only the Add sheet's Add saves. */
export function PantryEntryScreen() {
  const queryClient = useQueryClient();
  const [request] = useState(pantryEntry.take);

  // A household switch renders again through its read: a step of the household left closes.
  useHousehold();
  const left = request !== null && "step" in request && !mayRestore(queryClient, request.step);

  // A relaunch restores the route without the request that opened it.
  useEffect(() => {
    if (!request || left) closeSheet();
  }, [request, left]);

  if (!request || left) return null;

  if ("scan" in request) return <ScanEntry scanKey={request.scan} />;

  return request.step.row ? (
    <RowForm detail={request.detail} finish={request.finish} step={request.step} />
  ) : (
    <EntryStep detail={request.detail} step={request.step} onDone={request.finish} />
  );
}
