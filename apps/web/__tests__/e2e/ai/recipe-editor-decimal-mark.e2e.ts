/**
 * A German list pasted into a new recipe's editor reads with its own decimal mark: beside
 * "0,5 l Milch", "1.000 g Mehl" saves as 1000 g, not 1 g.
 */
import { randomUUID } from "node:crypto";

import { ingredientRows, linesOf, waitForRecipe } from "../harness/recipes";
import { callTrpc } from "../harness/trpc";
import { expect, test } from "./fixture";

test("a pasted German list saves 1.000 g as a thousand", async ({ aiStack, page }) => {
  const name = `Brot ${randomUUID().slice(0, 8)}`;
  // Pasted once the units map is in, so "g" and "l" read as units.
  const unitsLoaded = page.waitForResponse(
    (response) => response.url().includes("config.units") && response.ok()
  );

  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/recipes/new");
  await unitsLoaded;
  await page.getByPlaceholder("e.g., Chocolate Chip Cookies").fill(name);
  await ingredientRows(page).first().fill("1.000 g Mehl");
  // Filling the last row adds an empty one below it.
  await expect(ingredientRows(page)).toHaveCount(2);
  await ingredientRows(page).last().fill("0,5 l Milch");
  await page.getByPlaceholder("Step 1: Describe the step...").fill("Backen.");
  await page.getByRole("button", { name: "Create Recipe" }).click();
  await expect(page).toHaveURL(/\/recipes\/[0-9a-f-]{36}$/);

  const recipeId = page.url().split("/").at(-1)!;
  const saved = await waitForRecipe(
    aiStack.baseURL,
    aiStack.ownerCookies,
    recipeId,
    (recipe) => recipe.recipeIngredients.length === 2
  );

  expect(
    linesOf(saved).map(({ ingredientName, amount, unit }) => [ingredientName, amount, unit])
  ).toEqual([
    ["Mehl", 1000, "gram"],
    ["Milch", 0.5, "liter"],
  ]);
  await callTrpc(aiStack.baseURL, aiStack.ownerCookies, "recipes.delete", {
    recipes: [{ id: recipeId, version: saved.version }],
  });
});
