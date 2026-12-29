import React, { useEffect, useState } from "react";
import { closeSheet } from "@/lib/after-sheet";

import { draftHere } from "@norish/shared-react/offline";
import { useHousehold } from "@norish/shared-react/reader";

import { EntryStep } from "../components/entry-step";
import { RowForm, ScanEntry } from "../components/scan-step";
import { pantryEntry } from "../utils/pantry-add-requests";

/** A food's step over the Add sheet: typed or picked, a row's with Change, or a scanned code's.
 * Done hands it to the list; only the Add sheet's Add saves. */
export function PantryEntryScreen() {
  const household = useHousehold().household?.id ?? null;
  const [request, setRequest] = useState(pantryEntry.take);
  const step = request !== null && "step" in request ? draftHere(household, request.step) : null;
  // A step of a household since left closes.
  const left = request !== null && "step" in request && step === null;

  if (step && request && "step" in request && step !== request.step)
    setRequest({ ...request, step });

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
