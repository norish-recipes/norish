/** What a clear did to the shares of Planned Meals, for its Undo: kept as it runs, taken back after;
 * like the writers in `meal-shares.ts`, under the grocery list's lock. */
import { and, eq, or } from "drizzle-orm";

import type { DbTransaction } from "@norish/db/drizzle";
import type { GroceryClearUndo } from "@norish/db/schema";
import { groceries, plannedItemGroceries, plannedItems } from "@norish/db/schema";
import { groupBy } from "@norish/shared/lib/group-by";

import type { MealShareRow } from "./meal-shares";
import { isAnyOf } from "./array-params";
import { foodOfMeal, keepParts, sharesById } from "./meal-shares";

const endedOn = (lineIds: readonly string[]) =>
  isAnyOf(plannedItemGroceries.endedBy, lineIds, "uuid");

/** The household's meals with a food that ended as one of these lines left the list. */
export async function endedMealIds(
  tx: DbTransaction,
  householdId: string,
  lineIds: readonly string[]
): Promise<string[]> {
  const rows = await tx
    .selectDistinct({ id: plannedItems.id })
    .from(plannedItemGroceries)
    .innerJoin(plannedItems, eq(plannedItemGroceries.plannedItemId, plannedItems.id))
    .where(and(eq(plannedItems.householdId, householdId), endedOn(lineIds)));

  return rows.map((row) => row.id);
}

const linesOf = (shares: ReadonlyArray<Pick<MealShareRow, "groceryId">>) => [
  ...new Set(shares.flatMap((share) => share.groceryId ?? [])),
];

/** Every share of these meals, and every share on these lines. */
const sharesAround = (tx: DbTransaction, mealIds: readonly string[], lineIds: readonly string[]) =>
  tx
    .select()
    .from(plannedItemGroceries)
    .where(
      or(
        isAnyOf(plannedItemGroceries.plannedItemId, mealIds, "uuid"),
        isAnyOf(plannedItemGroceries.groceryId, lineIds, "uuid")
      )
    );

const versionsOf = async (tx: DbTransaction, lineIds: readonly string[]) =>
  Object.fromEntries(
    (
      await tx
        .select({ id: groceries.id, version: groceries.version })
        .from(groceries)
        .where(isAnyOf(groceries.id, lineIds, "uuid"))
    ).map((line) => [line.id, line.version])
  );

/** How a clear of these lines left the foods it ended, for its Undo to tell what changed since. */
export async function sharesAfterClear(
  tx: DbTransaction,
  clearedIds: readonly string[]
): Promise<Pick<GroceryClearUndo, "shares" | "versions">> {
  const ended = await tx.select().from(plannedItemGroceries).where(endedOn(clearedIds));

  if (ended.length === 0) return { shares: [], versions: {} };
  const foods = new Set(ended.map(foodOfMeal));
  const lineIds = linesOf(ended);
  const around = await sharesAround(
    tx,
    ended.map((share) => share.plannedItemId),
    lineIds
  );

  return {
    shares: around
      .filter((share) => foods.has(foodOfMeal(share)) || lineIds.includes(share.groceryId ?? ""))
      .map((share) => {
        const { id, groceryId, endedBy, held, mixed } = share;

        return { id, groceryId, endedBy, held, mixed, food: foodOfMeal(share) };
      }),
    versions: await versionsOf(tx, lineIds),
  };
}

/** The lines of a clear are back: each food it ended follows its meal again, unless its shares or their
 * other lines changed since; then its part stays, which no meal needs. Answers the meals followed. */
export async function restoreEndedShares(
  tx: DbTransaction,
  lineIds: readonly string[],
  { shares: was, versions, mixedIds }: GroceryClearUndo
): Promise<Set<string>> {
  if (was.length === 0) return new Set();
  const ended = await tx.select().from(plannedItemGroceries).where(endedOn(lineIds));
  const lines = linesOf(was);
  const now = await sharesAround(
    tx,
    ended.map((share) => share.plannedItemId),
    lines
  );
  const current = await versionsOf(tx, lines);
  const isAsLeft = ({ groceryId }: Pick<MealShareRow, "groceryId">) =>
    !groceryId || lineIds.includes(groceryId) || current[groceryId] === versions[groceryId];
  const then = new Map(was.map((share) => [share.id, share]));
  const gone = was.filter(({ id }) => !now.some((share) => share.id === id));
  const lost = new Set(gone.map((share) => share.food));
  const endedFoods = new Set(ended.map(foodOfMeal));
  const again = [...groupBy(now, foodOfMeal)].flatMap(([food, rows]) => {
    const own = rows.filter((share) => share.endedBy && lineIds.includes(share.endedBy));
    const unchanged = rows.every(({ id, endedBy }) => {
      const share = then.get(id);

      return share?.endedBy === endedBy && !lost.has(share.food);
    });

    return endedFoods.has(food) && unchanged && own.every(isAsLeft) ? own : [];
  });
  const cleared = now.filter((share) => mixedIds.includes(share.id) && isAsLeft(share));

  await tx.update(plannedItemGroceries).set({ endedBy: null }).where(sharesById(again));
  await tx.update(plannedItemGroceries).set({ mixed: false }).where(sharesById(cleared));
  // What still ended, or went with its meal, is a part no meal needs.
  const live = new Set([...now.filter((share) => !share.endedBy), ...again].map(({ id }) => id));

  await keepParts(
    tx,
    [...now, ...gone].filter(
      ({ id, groceryId }) => !live.has(id) && groceryId && lines.includes(groceryId)
    )
  );

  return new Set(again.map((share) => share.plannedItemId));
}
