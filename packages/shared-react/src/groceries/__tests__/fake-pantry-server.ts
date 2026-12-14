import type { inferRouterInputs, inferRouterOutputs } from "@trpc/server";

import type { PantryIngredientDto } from "@norish/shared/contracts";
import type { PantryEntryFields } from "@norish/shared/lib/pantry";
import type { AppRouter } from "@norish/trpc/client";
import {
  foldPantryAdd,
  foldPantrySave,
  pantrySaveIds,
  pantryStock,
} from "@norish/shared/lib/pantry";

import { createMockPantryIngredient } from "./test-utils";

type Inputs = inferRouterInputs<AppRouter>["pantry"];
type Outputs = inferRouterOutputs<AppRouter>["pantry"];

export const TODAY = "2026-12-13";

/** The Pantry's procedures over rows in memory, folding and answering as the router does.
 * `spellings` names the Ingredient of a typed name only the server knows. */
export function fakePantryServer(
  initial: readonly PantryIngredientDto[],
  spellings: Record<string, string> = {}
) {
  let rows = [...initial];
  const ofFood = (ingredientId: string) => rows.filter((row) => row.ingredientId === ingredientId);
  const drop = (ids: readonly string[]) => {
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
    put: (row: PantryIngredientDto) => {
      rows = [...rows, row];
    },
    addFood: async (input: Inputs["addFood"]): Promise<Outputs["addFood"]> => {
      const id = input.id ?? "minted";
      const name = "name" in input ? input.name : input.ingredientId.replace("i-", "");
      const ingredientId =
        "name" in input ? (spellings[name] ?? `i-${name.toLowerCase()}`) : input.ingredientId;
      const plan = foldPantryAdd(ofFood(ingredientId), { id, ...pantryStock(input) }, TODAY);

      if (plan.action !== "noop") drop(plan.deleteIds);
      if (plan.action === "insert") {
        rows = [...rows, createMockPantryIngredient({ id, ingredientId, name, ...plan.fields })];
      }
      if (plan.action === "update") change(plan.entryId, plan.fields);

      return {
        entries: rows.filter((row) => row.id === plan.entryId),
        removedIds: plan.action === "noop" ? [] : plan.deleteIds,
      };
    },
    saveFood: async (input: Inputs["saveFood"]): Promise<Outputs["saveFood"]> => {
      const ids = pantrySaveIds(input);
      const foods = new Set(
        rows.filter((row) => ids.includes(row.id)).map((row) => row.ingredientId)
      );
      const restocked = input.restock?.ingredientId;

      if (foods.size === 0 && restocked) foods.add(restocked);
      const food = foods.size === 1 ? [...foods].flatMap(ofFood) : [];
      const plan = foldPantrySave(food, input, TODAY);

      if (!plan) return { success: true, stale: true, removedIds: [] };
      drop(plan.removedIds);
      for (const { id, fields } of plan.updated) change(id, fields);
      rows = [
        ...rows,
        ...plan.added.map(({ id, fields }) => ({ ...food[0]!, id, ...fields, version: 1 })),
      ];

      return { success: true, stale: false, removedIds: plan.removedIds };
    },
  };
}
