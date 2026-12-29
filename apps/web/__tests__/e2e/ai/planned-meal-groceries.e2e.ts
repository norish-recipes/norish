/** Groceries added for a planned meal follow it: more servings add to an open line and put what is
 * extra beside a ticked one, deleting an open line ends its food, and deleting the meal takes the rest. */
import type { GroceryDto } from "@norish/shared/contracts";

import { clearDevicePreferences } from "../harness/device-preferences";
import { openGroceries, rowFor } from "../harness/groceries";
import { removePlans } from "../harness/plans";
import { callTrpc, queryTrpc } from "../harness/trpc";
import { seedRecipe } from "./cookbooks-support";
import { expect, test } from "./fixture";

test("a planned meal's groceries follow its servings and its delete", async ({
  browser,
  aiStack,
}) => {
  // A spec before this one on the same stack may have left lines, and the list ungrouped.
  await clearDevicePreferences();
  const left = await queryTrpc<{ groceries: GroceryDto[] }>(
    aiStack.baseURL,
    aiStack.ownerCookies,
    "groceries.list",
    undefined
  );

  if (left.groceries.length > 0) {
    await callTrpc(aiStack.baseURL, aiStack.ownerCookies, "groceries.delete", {
      groceries: left.groceries.map(({ id, version }) => ({ id, version })),
    });
  }
  const stamp = Date.now();
  const name = `Follow Stew ${stamp}`;
  const rice = `ricegrain ${stamp}`;
  const peas = `sweetpea ${stamp}`;
  const beans = `blackbean ${stamp}`;
  const recipeId = await seedRecipe(name, [rice, peas, beans], {
    servings: 2,
    recipeIngredients: [rice, peas, beans].map((ingredientName, order) => ({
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
  const serveOne = async (button: "More servings" | "Fewer servings") => {
    const editor = await openMeal();

    await editor.getByRole("button", { name: button }).click();
    await editor.getByRole("button", { name: "Save" }).click();
    await expect(editor).toBeHidden();
  };
  /** Ticks or unticks a food; the visible checkbox is clicked, as the input under it is hidden. */
  const tick = (food: string) =>
    rowFor(page, food).locator('[data-slot="checkbox"]').first().click();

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
    // Until the search answers, the only button with its name adds a note.
    await planning
      .getByRole("button")
      .filter({ hasText: name, hasNotText: "Add Note" })
      .first()
      .click();

    // The panel after planning adds the lines for the meal just planned.
    const groceries = page.getByRole("dialog", { name: "Add to Groceries" });

    await groceries.getByRole("button", { name: "Add", exact: true }).click();
    await expect(groceries).toBeHidden();
    await expect.poll(() => linesOf(rice)).toEqual(["open 200"]);
    await expect.poll(() => linesOf(peas)).toEqual(["open 200"]);
    await expect.poll(() => linesOf(beans)).toEqual(["open 200"]);

    // The peas and the beans are bought.
    await openGroceries(page);
    for (const food of [peas, beans]) {
      await tick(food);
      await expect.poll(() => linesOf(food)).toEqual(["done 200"]);
    }

    // One more serving: the open line grows, and the bought one gets a line for the extra.
    await serveOne("More servings");
    await expect.poll(() => linesOf(rice)).toEqual(["open 300"]);
    await expect.poll(() => linesOf(peas)).toEqual(["done 200", "open 100"]);
    await expect.poll(() => linesOf(beans)).toEqual(["done 200", "open 100"]);
    await openGroceries(page);
    await expect(rowFor(page, rice)).toContainText("300");

    // The extra beans are deleted, so the beans follow no more, bought or not.
    await rowFor(page, beans).getByRole("button", { expanded: false }).click();
    await rowFor(page, beans).getByRole("button", { name: /^100/ }).click();
    await page.getByRole("button", { name: "Delete", exact: true }).click();
    await expect.poll(() => linesOf(beans)).toEqual(["done 200"]);
    await serveOne("More servings");
    await expect.poll(() => linesOf(peas)).toEqual(["done 200", "open 200"]);
    expect(await linesOf(beans)).toEqual(["done 200"]);
    await openGroceries(page);
    await page.getByRole("button", { name: "1 done" }).click();
    await tick(beans);
    await expect.poll(() => linesOf(beans)).toEqual(["open 200"]);
    await serveOne("Fewer servings");
    await expect.poll(() => linesOf(peas)).toEqual(["done 200", "open 100"]);
    expect(await linesOf(beans)).toEqual(["open 200"]);

    // Without the meal only what was bought stays, and what no longer followed it.
    const editor = await openMeal();
    await editor.getByRole("button", { name: "Delete" }).click();
    await expect(editor).toBeHidden();
    await expect.poll(() => linesOf(rice)).toEqual([]);
    await expect.poll(() => linesOf(peas)).toEqual(["done 200"]);
    expect(await linesOf(beans)).toEqual(["open 200"]);
    await openGroceries(page);
    await expect(rowFor(page, rice)).toHaveCount(0);
  } finally {
    await context.close();
    await removePlans(aiStack.baseURL, aiStack.ownerCookies, (plan) => plan.recipeId === recipeId);
  }
});
