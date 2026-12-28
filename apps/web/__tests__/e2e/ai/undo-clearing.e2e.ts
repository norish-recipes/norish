/** Clearing asks nothing and offers Undo: the same lines come back, and their meal still has them. */
import type { GroceryDto } from "@norish/shared/contracts";

import type { Plan } from "../harness/plans";
import { openGroceries, rowFor } from "../harness/groceries";
import { removePlans } from "../harness/plans";
import { callTrpc, queryTrpc } from "../harness/trpc";
import { seedRecipe } from "./cookbooks-support";
import { expect, test } from "./fixture";

test("Undo brings back what Delete done and Clear list took, following its meal", async ({
  browser,
  aiStack: { baseURL, ownerCookies },
}) => {
  const stamp = Date.now();
  const [rice, peas] = [`ricegrain ${stamp}`, `sweetpea ${stamp}`];
  const recipeId = await seedRecipe(`Undo Stew ${stamp}`, [rice, peas], { servings: 2 });
  const date = new Date().toLocaleDateString("en-CA");
  const { id: itemId } = await callTrpc<{ id: string }>(
    baseURL,
    ownerCookies,
    "calendar.createItem",
    {
      date,
      slot: "Snack",
      itemType: "recipe",
      recipeId,
      servings: 2,
    }
  );

  await callTrpc(
    baseURL,
    ownerCookies,
    "groceries.create",
    [rice, peas].map((name) => ({
      name,
      amount: 200,
      unit: "gram",
      plannedMeal: { id: itemId, servings: 2, mealServings: 2 },
    }))
  );
  const lines = async () => {
    const { groceries } = await queryTrpc<{ groceries: GroceryDto[] }>(
      baseURL,
      ownerCookies,
      "groceries.list",
      undefined
    );

    return groceries
      .filter(({ name }) => name === rice || name === peas)
      .map(({ id, name, isDone, amount }) => ({ id, name, isDone, amount: Number(amount) }))
      .sort((a, b) => a.name!.localeCompare(b.name!) || Number(b.isDone) - Number(a.isDone));
  };
  const context = await browser.newContext({
    baseURL,
    storageState: { cookies: ownerCookies, origins: [] },
  });

  try {
    const page = await context.newPage();
    const toast = page.locator("[data-action-toast]");
    const undo = () => toast.getByRole("button", { name: "Undo" }).click({ timeout: 10_000 });

    await openGroceries(page);
    await rowFor(page, peas).locator('[data-slot="checkbox"]').first().click();
    await expect.poll(async () => (await lines())[1]?.isDone).toBe(true);
    const before = await lines();

    const deleteDone = async () => {
      await page
        .getByTestId("store-card")
        .filter({ hasText: "Unsorted" })
        .locator("button[aria-haspopup]")
        .first()
        .click();
      await page.getByRole("menuitem", { name: "Delete done" }).click();
    };
    const clearList = async () => {
      await page.getByRole("button", { name: "View Mode" }).click();
      await page.getByRole("menuitem", { name: "Clear list" }).click();
    };

    await deleteDone();
    await expect(toast).toContainText("cleared");
    await expect.poll(lines).toEqual([before[0]]);
    await undo();
    await expect(toast).toHaveCount(0);
    await expect.poll(lines).toEqual(before);

    await clearList();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(rowFor(page, rice)).toHaveCount(0);
    await expect.poll(lines).toEqual([]);
    await undo();
    await expect(rowFor(page, rice)).toBeVisible();
    await expect.poll(lines).toEqual(before);

    // The second clear's message covers the first's, whose Undo is there again after it.
    await expect(toast).toHaveCount(0);
    await deleteDone();
    await expect(toast).toContainText("cleared");
    const firstShown = Date.now();

    await expect.poll(lines).toEqual([before[0]]);
    // Halfway its eight seconds, so they would be over before the second message's are.
    await page.waitForTimeout(firstShown + 4000 - Date.now());
    await clearList();
    await expect.poll(lines).toEqual([]);
    await page.waitForTimeout(firstShown + 8500 - Date.now());
    await undo();
    await expect.poll(lines).toEqual([before[0]]);
    await expect(toast).toHaveCount(1);
    await undo();
    await expect.poll(lines).toEqual(before);

    // Still the meal's lines: the open one goes up, the bought one stays and the rest is asked for.
    const plans = await queryTrpc<Plan[]>(baseURL, ownerCookies, "calendar.listItems", {
      startISO: date,
      endISO: date,
    });

    await callTrpc(baseURL, ownerCookies, "calendar.editItem", {
      itemId,
      version: plans.find(({ id }) => id === itemId)!.version,
      servings: 3,
    });
    await expect(rowFor(page, rice)).toContainText("300");
    await expect
      .poll(lines)
      .toEqual([
        { ...before[0], amount: 300 },
        before[1],
        { id: expect.any(String), name: peas, isDone: false, amount: 100 },
      ]);
  } finally {
    await context.close();
    await removePlans(baseURL, ownerCookies, (plan) => plan.recipeId === recipeId);
  }
});
