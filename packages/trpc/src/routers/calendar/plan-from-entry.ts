import type { Slot } from "@norish/shared/contracts";

import type { CalendarProcedureContext } from "./planned-items-helpers";
import { canUseRecipe } from "../recipes/helpers";
import { createCalendarItem } from "./planned-items-helpers";

/** Plans another household's planned recipe on its day and slot in the reader's plan, once: the
 * original while the reader may use it, else the copy `saveCopy` answers. Answers the entry. */
export async function planFromEntry(
  ctx: CalendarProcedureContext,
  source: {
    id: string;
    recipeId: string;
    place: { date: string; slot: Slot };
    servings: number | null;
  },
  saveCopy: () => Promise<string>
) {
  const recipeId = (await canUseRecipe(ctx, source.recipeId)) ? source.recipeId : await saveCopy();
  const { item } = await createCalendarItem(
    ctx,
    { ...source.place, itemType: "recipe", recipeId, servings: source.servings ?? undefined },
    source.id
  );

  return { id: item.id, date: item.date };
}
