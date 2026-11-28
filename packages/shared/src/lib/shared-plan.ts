import { z } from "zod";

/** A plan the calendar shows besides the reader's own alone: one household sharing its plan with
 * the reader's, or every such household's layered into the reader's own ("all"). */
export const SharedPlanSchema = z.union([
  z.literal("all"),
  z.object({ householdId: z.uuid() }).strict(),
]);

export type SharedPlan = z.infer<typeof SharedPlanSchema>;

/** What a plan shows: the reader's own entries or not, and which sharing households' entries;
 * `sharers` are the households sharing their plan with the reader's now. Undefined: own alone. */
export function planHouseholds(
  plan: SharedPlan | undefined,
  sharers: readonly string[]
): { own: boolean; shared: string[] } {
  if (plan === undefined) return { own: true, shared: [] };
  if (plan === "all") return { own: true, shared: [...sharers] };

  return { own: false, shared: sharers.includes(plan.householdId) ? [plan.householdId] : [] };
}

/** `selected` while the shares it names are live, else undefined: the reader's own plan. */
export function livePlan(
  selected: SharedPlan | undefined,
  sharers: readonly string[]
): SharedPlan | undefined {
  if (selected === undefined || sharers.length === 0) return undefined;
  if (selected === "all") return selected;

  return sharers.includes(selected.householdId) ? selected : undefined;
}

/** The plan a read's input names; undefined: the reader's own alone. */
function planOf(plan: unknown): SharedPlan | undefined {
  if (plan === "all") return plan;

  return typeof plan === "object" &&
    plan !== null &&
    "householdId" in plan &&
    typeof plan.householdId === "string"
    ? { householdId: plan.householdId }
    : undefined;
}

/** The range and plan a calendar read's input names, read from a cache key; null for any other. */
export function calendarInputOf(
  input: unknown
): { range: { startISO: string; endISO: string }; plan: SharedPlan | undefined } | null {
  if (typeof input !== "object" || input === null) return null;
  if (!("startISO" in input) || !("endISO" in input)) return null;
  const { startISO, endISO } = input;

  if (typeof startISO !== "string" || typeof endISO !== "string") return null;

  return { range: { startISO, endISO }, plan: "plan" in input ? planOf(input.plan) : undefined };
}
