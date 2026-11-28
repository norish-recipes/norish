"use client";

import { createStore, useStore } from "zustand";

import type { SharedPlan } from "@norish/shared/lib/shared-plan";
import { livePlan, planHouseholds } from "@norish/shared/lib/shared-plan";

import { useHousehold } from "../reader/use-household";
import { usePermissions } from "../reader/use-permissions";

type Held = { householdId: string | null; plan: SharedPlan | undefined };

// The device's choice for this run of the app, kept with the household it was made in.
const planStore = createStore<Held>(() => ({ householdId: null, plan: undefined }));

/** One choice of the plan switch, by a key unique among them: the Reader's own plan, one sharing
 * household's by `name`, or all layered into the own one, `message` "both" for one sharer. */
export type PlanChoice = { key: string; plan: SharedPlan | undefined } & (
  | { kind: "own"; name: string }
  | { kind: "household"; name: string }
  | { kind: "all"; message: "both" | "all" }
);

/**
 * The calendar's plan switch: the plan shown, its choices (none while no meal plan is shared with
 * the Reader's household) and the select. A plan whose share ended, or one chosen in another
 * household, falls back to the Reader's own.
 */
export function usePlanSwitch() {
  const { householdId, planSharers } = usePermissions(({ householdId, planSharers }) => ({
    householdId,
    planSharers,
  }));
  const { household } = useHousehold();
  const held = useStore(planStore);
  const sharerIds = planSharers.map((sharer) => sharer.id);
  const plan = held.householdId === householdId ? livePlan(held.plan, sharerIds) : undefined;
  const choices: PlanChoice[] =
    householdId && planSharers.length > 0
      ? [
          { key: "own", kind: "own", plan: undefined, name: household?.name ?? "" },
          ...planSharers.map((sharer) => ({
            key: sharer.id,
            kind: "household" as const,
            plan: { householdId: sharer.id },
            name: sharer.name,
          })),
          {
            key: "all",
            kind: "all",
            plan: "all",
            message: planSharers.length > 1 ? "all" : "both",
          },
        ]
      : [];

  return {
    plan,
    choices,
    /** Whether the plan shown holds the Reader's own entries, which can be added to. */
    showsOwn: planHouseholds(plan, sharerIds).own,
    isSelected: (choice: PlanChoice) => samePlan(choice.plan, plan),
    select: (next: SharedPlan | undefined) => planStore.setState({ householdId, plan: next }),
  };
}

/** Before the calendar opens on a day to show the Reader's own entry: a plan that shows it, the
 * own one unless both plans are layered. */
export function showOwnPlan() {
  const held = planStore.getState();

  if (held.plan !== "all") planStore.setState({ ...held, plan: undefined });
}

/** Whether two plans are the same plan. */
export function samePlan(a: SharedPlan | undefined, b: SharedPlan | undefined): boolean {
  if (a === undefined || b === undefined || a === "all" || b === "all") return a === b;

  return a.householdId === b.householdId;
}
