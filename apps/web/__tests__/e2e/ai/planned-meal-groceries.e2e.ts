/** Groceries added for a planned meal follow it: more servings add to an open line and put what is
 * extra beside a ticked one, and deleting the meal takes the open ones off. */
import type { GroceryDto } from "@norish/shared/contracts";

import { openGroceries, rowFor } from "../harness/groceries";
import { removePlans } from "../harness/plans";
import { queryTrpc } from "../harness/trpc";
import { seedRecipe } from "./cookbooks-support";
import { expect, test } from "./fixture";

test("a planned meal's groceries follow its servings and its delete", async ({
  browser,
  aiStack,
}) => {
  const stamp = Date.now();
  const name = `Follow Stew ${stamp}`;
  const rice = `ricegrain ${stamp}`;
  const peas = `sweetpea ${stamp}`;
  const recipeId = await seedRecipe(name, [rice, peas], {
    servings: 2,
    recipeIngredients: [rice, peas].map((ingredientName, order) => ({
      ingredientName,
      ingredientId: null,
      amount: 200,
      unit: "gram",
      systemUsed: "metric" as const,
      order,
    })),
  });
  const context = await browser.newContext({
    baseURL: aiStack.baseURL,
    storageState: { cookies: aiStack.ownerCookies, origins: [] },
  });
  const page = await context.newPage();
  const today = new Date().toLocaleDateString("en-CA");
  /** The amounts of a food's lines, as "done" or "open", in order. */
  const linesOf = async (food: string) => {
    const { groceries } = await queryTrpc<{ groceries: GroceryDto[] }>(
      aiStack.baseURL,
      aiStack.ownerCookies,
      "groceries.list",
      undefined
    );

    return groceries
      .filter((line) => line.name === food)
      .map((line) => `${line.isDone ? "done" : "open"} ${Number(line.amount)}`)
      .sort((a, b) => a.localeCompare(b));
  };
  const openMeal = async () => {
    await page.goto("/calendar");
    await page.getByText(name).first().click();

    return page.getByRole("dialog", { name: "Edit Planned Recipe" });
  };

  try {
    await removePlans(
      aiStack.baseURL,
      aiStack.ownerCookies,
      (plan) => plan.date === today && plan.slot === "Dinner"
    );
    await page.goto("/");
    await page.getByRole("button", { name: "Add Recipe Dinner" }).click();
    const planning = page.getByRole("dialog").first();

    await planning.getByRole("textbox").fill(name);
    await planning.getByRole("button").filter({ hasText: name }).first().click();

    // The panel after planning adds the lines for the meal just planned.
    const groceries = page.getByRole("dialog", { name: "Add to Groceries" });

    await groceries.getByRole("button", { name: "Add", exact: true }).click();
    await expect(groceries).toBeHidden();
    await expect.poll(() => linesOf(rice)).toEqual(["open 200"]);
    await expect.poll(() => linesOf(peas)).toEqual(["open 200"]);

    // The peas are bought; the visible checkbox is clicked, as the input under it is hidden.
    await openGroceries(page);
    await rowFor(page, peas).locator('[data-slot="checkbox"]').first().click();
    await expect.poll(() => linesOf(peas)).toEqual(["done 200"]);

    // One more serving: the open line grows, and the bought one gets a line for the extra.
    let editor = await openMeal();

    await editor.getByRole("button", { name: "More servings" }).click();
    await editor.getByRole("button", { name: "Save" }).click();
    await expect(editor).toBeHidden();
    await expect.poll(() => linesOf(rice)).toEqual(["open 300"]);
    await expect.poll(() => linesOf(peas)).toEqual(["done 200", "open 100"]);
    await openGroceries(page);
    await expect(rowFor(page, rice)).toContainText("300");

    // Without the meal only what was bought stays.
    editor = await openMeal();
    await editor.getByRole("button", { name: "Delete" }).click();
    await expect(editor).toBeHidden();
    await expect.poll(() => linesOf(rice)).toEqual([]);
    await expect.poll(() => linesOf(peas)).toEqual(["done 200"]);
    await openGroceries(page);
    await expect(rowFor(page, rice)).toHaveCount(0);
  } finally {
    await context.close();
    await removePlans(aiStack.baseURL, aiStack.ownerCookies, (plan) => plan.recipeId === recipeId);
  }
});
