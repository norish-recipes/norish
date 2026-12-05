import { randomUUID } from "node:crypto";
import type { Page } from "@playwright/test";
import { expect } from "@playwright/test";

import type { LineResolution } from "@norish/db/repositories/ingredients";
import type { FullRecipeDTO, FullRecipeInsertDTO } from "@norish/shared/contracts";
import { getHouseholdIdForUser } from "@norish/db/repositories/households";
import { createRecipeWithRefs } from "@norish/db/repositories/recipes";
import { lineNamesNoFood } from "@norish/shared/lib/ingredient-text";

import type { SessionCookies } from "./auth";
import { mintFood } from "./foods";
import { callTrpc, queryTrpc, TrpcHttpError } from "./trpc";

/**
 * A recipe with these amount-less lines, saved through tRPC as the recipe form
 * saves one; `extra` overrides any field of the form's payload. Answers its id.
 */
export function createRecipe(
  baseURL: string,
  cookies: SessionCookies,
  name: string,
  lines: readonly string[],
  extra: Record<string, unknown> = {}
): Promise<string> {
  return callTrpc<string>(baseURL, cookies, "recipes.create", {
    name,
    systemUsed: "metric",
    servings: 2,
    recipeIngredients: lines.map((ingredientName, order) => ({
      ingredientName,
      ingredientId: null,
      amount: null,
      unit: null,
      order,
    })),
    steps: [],
    tags: [],
    cuisines: [],
    categories: [],
    images: [],
    videos: [],
    ...extra,
  });
}

/** The ids of every recipe named exactly this that the signed-in reader may view, oldest first. */
export async function recipeIdsNamed(
  baseURL: string,
  cookies: SessionCookies,
  name: string
): Promise<string[]> {
  const { recipes } = await queryTrpc<{ recipes: Array<{ id: string; name: string }> }>(
    baseURL,
    cookies,
    "recipes.list",
    { search: name, searchFields: ["title"], limit: 200, sortMode: "dateAsc" }
  );

  return recipes.filter((recipe) => recipe.name === name).map((recipe) => recipe.id);
}

/** The id of the recipe named exactly this that the reader may view; fails when there is none. */
export async function recipeIdNamed(
  baseURL: string,
  cookies: SessionCookies,
  name: string
): Promise<string> {
  const [id] = await recipeIdsNamed(baseURL, cookies, name);

  if (!id) throw new Error(`No recipe is named ${name}`);

  return id;
}

/**
 * A recipe written through the repositories, past the resolver and any AI pass: each line an
 * amount-less food by name, minted where new (a heading names none). Answers its id.
 */
export async function seedRecipe(
  userId: string,
  name: string,
  lines: readonly string[] = [],
  extra: Partial<FullRecipeInsertDTO> & { id?: string } = {}
): Promise<string> {
  const { id = randomUUID(), ...payload } = extra;
  const resolutions = new Map<string, LineResolution | null>();
  const householdId = await getHouseholdIdForUser(userId);

  if (!householdId) throw new Error(`${userId} has no household`);
  for (const line of lines) {
    if (!lineNamesNoFood({ text: line, amount: null })) {
      resolutions.set(line, { foods: [await mintFood(householdId, line)], joined: null });
    }
  }

  await createRecipeWithRefs(id, userId, {
    name,
    servings: 2,
    systemUsed: "metric",
    recipeIngredients: lines.map((ingredientName, order) => ({
      ingredientName,
      ingredientId: null,
      amount: null,
      unit: null,
      order,
    })),
    ...payload,
    ingredientResolutions: resolutions,
  });

  return id;
}

/** The recipe as the reader the cookies sign in sees it; null while it is not there. */
export async function readRecipe(
  baseURL: string,
  cookies: SessionCookies,
  id: string
): Promise<FullRecipeDTO | null> {
  try {
    return await queryTrpc<FullRecipeDTO>(baseURL, cookies, "recipes.get", { id });
  } catch (error) {
    if (error instanceof TrpcHttpError && error.status === 404) return null;
    throw error;
  }
}

/** The recipe named exactly this as the reader sees it; null for none. */
export async function recipeNamed(
  baseURL: string,
  cookies: SessionCookies,
  name: string
): Promise<FullRecipeDTO | null> {
  const [id] = await recipeIdsNamed(baseURL, cookies, name);

  return id ? await readRecipe(baseURL, cookies, id) : null;
}

/** Wait until the stored recipe is `ready`. */
export async function waitForRecipe(
  baseURL: string,
  cookies: SessionCookies,
  id: string,
  ready: (recipe: FullRecipeDTO) => boolean = () => true
): Promise<FullRecipeDTO> {
  let recipe: FullRecipeDTO | null = null;

  await expect
    .poll(
      async () => {
        recipe = await readRecipe(baseURL, cookies, id);

        return recipe !== null && ready(recipe);
      },
      { timeout: 30_000 }
    )
    .toBe(true);

  return recipe!;
}

/** The recipe editor's ingredient rows, in order. */
export function ingredientRows(page: Page) {
  return page
    .locator("section")
    .filter({ has: page.getByRole("heading", { name: /Ingredients/ }) })
    .locator("textarea:visible");
}

/** A recipe's lines in its own system, with numeric amounts. */
export const linesOf = (recipe: FullRecipeDTO) =>
  recipe.recipeIngredients
    .filter((line) => line.systemUsed === recipe.systemUsed)
    .map(({ id, ingredientName, amount, amountMax, unit, order }) => ({
      id,
      ingredientName,
      amount: amount == null ? null : Number(amount),
      amountMax: amountMax == null ? null : Number(amountMax),
      unit,
      order: Number(order),
    }));
