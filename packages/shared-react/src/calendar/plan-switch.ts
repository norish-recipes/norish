"use client";

import { createStore, useStore } from "zustand";

import type { SharedPlan } from "@norish/shared/lib/shared-plan";
import { livePlan, planHouseholds } from "@norish/shared/lib/shared-plan";

import { usePermissions } from "../reader/use-permissions";

type Held = { householdId: string | null; plan: SharedPlan | undefined };

// The device's choice for this run of the app, kept with the household it was made in.
const planStore = createStore<Held>(() => ({ householdId: null, plan: undefined }));

/** One choice of the plan switch: the Reader's own plan, one sharing household's, or all. */
export type PlanChoice =
  | { kind: "own"; plan: undefined }
  | { kind: "household"; plan: SharedPlan; name: string }
  | { kind: "all"; plan: SharedPlan; households: number };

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
  const held = useStore(planStore);
  const sharerIds = planSharers.map((sharer) => sharer.id);
  const plan = held.householdId === householdId ? livePlan(held.plan, sharerIds) : undefined;
  const choices: PlanChoice[] =
    householdId && planSharers.length > 0
      ? [
          { kind: "own", plan: undefined },
          ...planSharers.map((sharer) => ({
            kind: "household" as const,
            plan: { householdId: sharer.id },
            name: sharer.name,
          })),
          { kind: "all", plan: "all", households: planSharers.length },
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

/** Whether two plans are the same plan. */
export function samePlan(a: SharedPlan | undefined, b: SharedPlan | undefined): boolean {
  if (a === undefined || b === undefined || a === "all" || b === "all") return a === b;

  return a.householdId === b.householdId;
}
