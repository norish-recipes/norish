/**
 * The recipe editor's lines, in a browser: "For the sauce:" saves as a heading, "1-2 EL Olivenöl"
 * saves as a range the recipe page shows as "1–2", and the editor reopened and saved untouched
 * leaves the stored lines as they were.
 */
import { randomUUID } from "node:crypto";
import type { Page } from "@playwright/test";

import type { FullRecipeDTO } from "@norish/shared/contracts";

import { createRecipe, waitForRecipe } from "../harness/recipes";
import { callTrpc } from "../harness/trpc";
import { expect, test } from "./fixture";

const NAME = `Editor lines ${randomUUID().slice(0, 8)}`;

/** The editor's ingredient rows, in order. */
function ingredientRows(page: Page) {
  return page
    .locator("section")
    .filter({ has: page.getByRole("heading", { name: /Ingredients/ }) })
    .locator("textarea:visible");
}

async function openEditor(page: Page, recipeId: string): Promise<void> {
  await page.goto(`/recipes/edit/${recipeId}`);
  await expect(ingredientRows(page).first()).toHaveValue("flour");
}

const linesOf = (recipe: FullRecipeDTO) =>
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

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
});

test("a typed heading and range save, and an untouched save keeps the lines", async ({
  aiStack,
  page,
}) => {
  const recipeId = await createRecipe(aiStack.baseURL, aiStack.ownerCookies, NAME, ["flour"], {
    steps: [{ step: "Whisk.", order: 0, systemUsed: "metric" }],
  });

  // Typed once the units map is in, so the range's unit word reads as its unit.
  const unitsLoaded = page.waitForResponse(
    (response) => response.url().includes("config.units") && response.ok()
  );

  await openEditor(page, recipeId);
  await unitsLoaded;
  await ingredientRows(page).last().click();
  await page.keyboard.type("For the sauce:");
  // Typing in the last row adds an empty one below it.
  await expect(ingredientRows(page)).toHaveCount(3);
  await ingredientRows(page).last().click();
  await page.keyboard.type("1-2 EL Olivenöl");
  await page.getByRole("button", { name: "Save Changes" }).click();

  const saved = await waitForRecipe(
    aiStack.baseURL,
    aiStack.ownerCookies,
    recipeId,
    (recipe) => recipe.recipeIngredients.length === 3
  );

  expect(
    linesOf(saved).map(({ ingredientName, amount, amountMax, unit }) => [
      ingredientName,
      amount,
      amountMax,
      unit,
    ])
  ).toEqual([
    ["flour", null, null, null],
    ["# For the sauce", null, null, null],
    ["Olivenöl", 1, 2, "tablespoon"],
  ]);

  await page.goto(`/recipes/${recipeId}`);
  await expect(
    page.getByRole("listitem").filter({ hasText: "Olivenöl", visible: true }).first()
  ).toContainText(/1–2\s*tablespoons/);

  // Reopened and saved untouched: the stored lines stay exactly as they were.
  await openEditor(page, recipeId);
  await expect(ingredientRows(page)).toHaveCount(4);
  await page.getByRole("button", { name: "Save Changes" }).click();
  await expect(page).toHaveURL(new RegExp(`/recipes/${recipeId}$`));

  const again = await waitForRecipe(aiStack.baseURL, aiStack.ownerCookies, recipeId);

  expect(linesOf(again)).toEqual(linesOf(saved));
  await callTrpc(aiStack.baseURL, aiStack.ownerCookies, "recipes.delete", {
    recipes: [{ id: recipeId, version: again.version }],
  });
});
