import { useState } from "react";

import type { PantryStock } from "@norish/shared/lib/pantry";

import type { ToAddFood } from "./types";
import type { PantryAddStep, PantryScanStep } from "./use-pantry-add-screen";
import { scanOf } from "./use-pantry-add-screen";

/** A row's entry step of both apps: its food, which Change replaces through "Which food is this?"
 * starting at a typed name. A scanned code's asks for its food until one is chosen. */
export function useRowStep(
  step: PantryScanStep | PantryAddStep,
  finish: (stock: PantryStock, chosen: ToAddFood) => boolean
) {
  const [chosen, setChosen] = useState(step.food);
  const [changed, setChanged] = useState(false);
  const named = typeof step.food === "string" ? step.food : null;

  return {
    chosen,
    choose: setChosen,
    /** The food field shows in place of the food. */
    changing: changed || step.food === null,
    /** Where the food field starts. */
    first: named ?? "",
    scan: scanOf(step),
    change: () => {
      setChosen(named);
      setChanged(true);
    },
    done: (stock: PantryStock) => chosen !== null && finish(stock, chosen),
  };
}
