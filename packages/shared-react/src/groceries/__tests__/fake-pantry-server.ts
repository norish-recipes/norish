import type { inferRouterInputs, inferRouterOutputs } from "@trpc/server";

import type { PantryIngredientDto } from "@norish/shared/contracts";
import type { PantryEntryFields } from "@norish/shared/lib/pantry";
import type { AppRouter } from "@norish/trpc/client";
import {
  foldPantryAdd,
  foldPantryEdit,
  foldPantryUseUp,
  pantryStock,
} from "@norish/shared/lib/pantry";

import { createMockPantryIngredient } from "./test-utils";

type Inputs = inferRouterInputs<AppRouter>["pantry"];
type Outputs = inferRouterOutputs<AppRouter>["pantry"];

export const TODAY = "2026-12-13";

const refusedStale = { success: true, stale: true, id: null };
const stored = (id: string | null) => ({ success: true, stale: false, id });

/** The Pantry's procedures over rows in memory, folding and answering as the router does.
 * `spellings` names the Ingredient of a typed name only the server knows. */
export function fakePantryServer(
  initial: readonly PantryIngredientDto[],
  spellings: Record<string, string> = {}
) {
  let rows = [...initial];
  const find = (id: string) => rows.find((row) => row.id === id);
  const ofFood = (ingredientId: string) => rows.filter((row) => row.ingredientId === ingredientId);
  const drop = (ids: readonly (string | null)[]) => {
    rows = rows.filter((row) => !ids.includes(row.id));
  };
  const change = (id: string, fields: Partial<PantryEntryFields>) => {
    rows = rows.map((row) =>
      row.id === id ? { ...row, ...fields, version: row.version + 1 } : row
    );
  };

  return {
    rows: () => rows,
    /** A housemate's writes. */
    change,
    drop,
    add: async (input: Inputs["add"]): Promise<Outputs["add"]> => {
      const id = input.id ?? "minted";
      const name = "name" in input ? input.name : input.ingredientId.replace("i-", "");
      const ingredientId =
        "name" in input ? (spellings[name] ?? `i-${name.toLowerCase()}`) : input.ingredientId;
      const plan = foldPantryAdd(ofFood(ingredientId), { id, ...pantryStock(input) }, TODAY);

      if (plan.action === "insert") {
        rows = [...rows, createMockPantryIngredient({ id, ingredientId, name, ...plan.fields })];
      }
      if (plan.action === "update") {
        drop(plan.deleteIds);
        change(plan.entryId, plan.fields);
      }

      return plan.entryId;
    },
    edit: async ({ id, version, ...stock }: Inputs["edit"]): Promise<Outputs["edit"]> => {
      const entry = find(id);

      if (entry?.version !== version) return refusedStale;
      const plan = foldPantryEdit(ofFood(entry.ingredientId), id, stock);

      if (plan.action === "notFound") return refusedStale;
      if (plan.action === "update") {
        drop([plan.removeId]);
        change(plan.entryId, plan.fields);
      }

      return stored(plan.entryId);
    },
    markUsedUp: async ({ id, version }: Inputs["markUsedUp"]): Promise<Outputs["markUsedUp"]> => {
      const entry = find(id);

      if (!entry) return refusedStale;
      const plan = foldPantryUseUp(ofFood(entry.ingredientId), id);

      if (plan.action === "noop") return stored(id);
      if (entry.version !== version) return refusedStale;
      if (plan.action === "delete") drop([id]);
      else change(id, plan.fields);

      return stored(plan.action === "delete" ? null : id);
    },
    remove: async ({ id, seen, tentative }: Inputs["remove"]): Promise<Outputs["remove"]> => {
      const entry = find(id);

      if (!entry) {
        return tentative || seen?.some((held) => find(held.id)) ? refusedStale : stored(null);
      }
      const current = ofFood(entry.ingredientId);
      const versions = new Map(seen?.map((held) => [held.id, held.version]));
      const asSeen = (held: PantryIngredientDto) => versions.get(held.id) === held.version;

      if (seen && (versions.size !== current.length || !current.every(asSeen))) return refusedStale;
      drop(current.map((row) => row.id));

      return stored(null);
    },
  };
}
