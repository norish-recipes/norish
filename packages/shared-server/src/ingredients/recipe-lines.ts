import type { RecipeLineAlias } from "@norish/db/repositories/ingredient-aliases";
import type { LineResolution } from "@norish/db/repositories/ingredients";
import type { EntryWriteOptions } from "@norish/db/repositories/list-entries";
import type { MutationOutcome } from "@norish/db/repositories/mutation-outcomes";
import type {
  CreateRecipeResult,
  WithIngredientResolutions,
} from "@norish/db/repositories/recipes";
import type { RecipeCopy } from "@norish/db/repositories/saved-copies";
import type { FullRecipeInsertDTO, FullRecipeUpdateDTO } from "@norish/shared/contracts";
import type { LineJoin } from "@norish/shared/lib/line-foods";
import { getHouseholdIdForUser } from "@norish/db/repositories/households";
import {
  findIngredientNamesByIds,
  findRecipeLineAliases,
} from "@norish/db/repositories/ingredient-aliases";
import { recipeHouseholdId } from "@norish/db/repositories/list-entries";
import { createRecipeWithRefs, updateRecipeWithRefs } from "@norish/db/repositories/recipes";
import { getUnits } from "@norish/shared-server/config/server-config-loader";
import { withUsableRecipeLinks } from "@norish/shared-server/ingredients/recipe-links";
import { createLogger } from "@norish/shared-server/logger";
import { announceRecipeListsChanged } from "@norish/shared-server/realtime/list-changes";
import { withSizeInName } from "@norish/shared/lib/ingredient-line";
import { lineNamesNoFood } from "@norish/shared/lib/ingredient-text";
import { distinctFoods, joinOf } from "@norish/shared/lib/line-foods";

import type { ResolveActor } from "./resolver";
import { cleanIngredientText, resolveLineFoods, resolveParts, writeResolved } from "./resolver";

type SourceListener = (recipeId: string) => Promise<void>;

const log = createLogger("recipe-sources");
const sourceListener = Symbol.for("norish:recipe-source-written");
const listeners = globalThis as { [sourceListener]?: SourceListener };

/** The queue listens for committed sources across imports, copies and edits. */
export function onRecipeSourceWritten(listener: SourceListener | undefined): void {
  listeners[sourceListener] = listener;
}

function announceSource(recipeId: string): void {
  void listeners[sourceListener]?.(recipeId).catch((err: unknown) => {
    log.warn({ err, recipeId }, "Could not queue site icon");
  });
}

interface RecipeLineInput {
  /** The stored line this one saves over, if any. */
  id?: string;
  ingredientId?: string | null;
  ingredientName?: string;
  amount?: unknown;
  amountMax?: unknown;
  unit?: string | null;
  /**
   * The texts to resolve the line's foods from, in order, where an import already knows them
   * (Mealie's, Tandoor's or an archive's food names); read, never stored.
   */
  foodTexts?: readonly string[];
  /** How several `foodTexts` go together. */
  joined?: LineJoin | null;
}

/**
 * Resolve a payload's lines before the recipe write (by `foodTexts`, else its text): an
 * id-only line takes its food's name, an empty one is dropped, an unchanged one keeps its food.
 */
export async function withResolvedIngredients<
  L extends RecipeLineInput,
  P extends { recipeIngredients?: L[] },
>(payload: P, actor: ResolveActor, recipeId?: string): Promise<WithIngredientResolutions<P>> {
  const lines = payload.recipeIngredients;

  if (!lines?.length) return { ...payload, ingredientResolutions: new Map() };

  const namesById = await findIngredientNamesByIds(
    actor.householdId,
    lines.flatMap((line) =>
      !cleanIngredientText(line.ingredientName ?? "") && line.ingredientId
        ? [line.ingredientId]
        : []
    )
  );
  const units = await getUnits();
  // A line whose text is markup alone names no food and is no line; a size sent as its unit
  // ("large") opens its name, as the 0.28 upgrade moves a stored one.
  const written = lines.flatMap((line) => {
    const text =
      cleanIngredientText(line.ingredientName ?? "") ||
      cleanIngredientText(namesById.get(line.ingredientId ?? "") ?? "");

    if (!text) return [];
    const sent = {
      amount:
        typeof line.amount === "number" || typeof line.amount === "string" ? line.amount : null,
      amountMax: typeof line.amountMax === "number" ? line.amountMax : null,
      unit: line.unit ?? null,
      name: text,
    };
    const sized = withSizeInName(sent, units);

    return [
      sized === sent
        ? { ...line, ingredientName: text }
        : { ...line, unit: sized.unit, ingredientName: sized.name },
    ];
  });
  const stored = recipeId
    ? await findRecipeLineAliases(
        written.flatMap((line) => (line.id ? [line.id] : [])),
        null
      )
    : new Map<string, RecipeLineAlias>();
  const resolved = new Map<string, LineResolution | null>();
  const foodTexts = new Map<string, string>();

  for (const line of written) {
    const kept = line.id ? stored.get(line.id) : undefined;

    if (
      kept &&
      kept.recipeId === recipeId &&
      kept.name === line.ingredientName &&
      !resolved.has(line.ingredientName)
    ) {
      resolved.set(line.ingredientName, kept);
    }
  }
  for (const line of written) {
    const text = line.ingredientName;
    const named = (line.foodTexts ?? []).map(cleanIngredientText).filter(Boolean);

    if (
      lineNamesNoFood({ text, amount: line.amount }) ||
      resolved.has(text) ||
      foodTexts.has(text)
    ) {
      continue;
    }
    // Several texts name a food each; without a join only the first is read, as a line shows it.
    if (named.length > 1 && line.joined) {
      const foods = distinctFoods(await resolveParts(named, actor));

      resolved.set(text, { foods, joined: joinOf(foods, line.joined) });
    } else {
      foodTexts.set(text, named[0] ?? text);
    }
  }

  const foods = await resolveLineFoods([...foodTexts.values()], actor);

  [...foodTexts.keys()].forEach((text, index) => resolved.set(text, foods[index] ?? null));

  return { ...payload, recipeIngredients: written, ingredientResolutions: resolved };
}

/** Who writes a recipe: the household its lines resolve in is the recipe's, read when they resolve. */
type LineActor = Omit<ResolveActor, "householdId">;

/** The household a recipe's lines resolve in (ADR-0042): the recipe's, else its Owner's for a new one. */
export async function lineHousehold(userId: string, recipeId?: string): Promise<string> {
  const householdId =
    (recipeId ? await recipeHouseholdId(recipeId) : null) ?? (await getHouseholdIdForUser(userId));

  if (!householdId) throw new Error("A recipe's Owner has no household");

  return householdId;
}

/**
 * Create a recipe with its lines resolved: the one way a recipe is written
 * from a payload. Resolved again should a food go away before the write.
 */
export function createResolvedRecipe(
  recipeId: string,
  userId: string,
  payload: FullRecipeInsertDTO,
  actor: LineActor,
  options: { entryOptions?: EntryWriteOptions; copy?: RecipeCopy } = {}
): Promise<CreateRecipeResult | null> {
  return writeResolved(
    async () => {
      const householdId = await lineHousehold(userId);

      return withResolvedIngredients(await withUsableRecipeLinks(payload, householdId), {
        ...actor,
        householdId,
      });
    },
    (resolved) =>
      createRecipeWithRefs(recipeId, userId, resolved, options.entryOptions, options.copy)
  ).then(async (created) => {
    // Its Tags, Cuisines and Categories may be new entries, and count one recipe more.
    if (created?.status === "inserted") {
      if (payload.url) announceSource(created.recipeId);
      await announceRecipeListsChanged(created.recipeId);
    }

    return created;
  });
}

/** Update a recipe with its lines resolved, as `createResolvedRecipe` creates one. */
export function updateResolvedRecipe(
  recipeId: string,
  userId: string,
  payload: FullRecipeUpdateDTO,
  actor: LineActor,
  version?: number,
  entryOptions?: EntryWriteOptions
): Promise<MutationOutcome<number | null>> {
  return writeResolved(
    async () => {
      const householdId = await lineHousehold(userId, recipeId);

      return withResolvedIngredients(
        await withUsableRecipeLinks(payload, householdId),
        { ...actor, householdId },
        recipeId
      );
    },
    (resolved) => updateRecipeWithRefs(recipeId, userId, resolved, version, entryOptions)
  ).then(async (updated) => {
    if (updated.applied) {
      if (payload.url) announceSource(recipeId);
      await announceRecipeListsChanged(recipeId);
    }

    return updated;
  });
}
