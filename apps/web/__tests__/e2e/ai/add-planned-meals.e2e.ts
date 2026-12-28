/** The groceries of several planned meals added at once: from Groceries and from the calendar, a
 * meal or a food at a time, taken back with Undo, and not twice for the same week. */
import { randomUUID } from "node:crypto";
import type { Browser, Page } from "@playwright/test";

import type { GroceryDto } from "@norish/shared/contracts";

import type { SessionCookies } from "../harness/auth";
import type { AIE2EStack } from "./fixture";
import { closeAndDelete } from "../harness/accounts";
import { signedInContext, signIn } from "../harness/auth";
import { openGroceries, rowFor } from "../harness/groceries";
import { seedRecipe } from "../harness/recipes";
import { callTrpc, queryTrpc } from "../harness/trpc";
import { signUpThrowawayUser } from "./admin-users-support";
import { expect, test } from "./fixture";

type Line = [food: string, amount: number];

/** Someone with a household of their own, so the panel holds only this test's meals. */
async function newcomer(browser: Browser, stack: AIE2EStack, phone = false) {
  const user = await signUpThrowawayUser(stack, {
    email: `planned-meals-${randomUUID()}@norish.test`,
    password: "planned-meals-password-1",
    name: "Planned Meals",
  });
  const cookies = await signIn(stack.baseURL, user);
  const context = await signedInContext(browser, stack.baseURL, user);
  const page = await context.newPage();

  if (phone) await page.setViewportSize({ width: 390, height: 844 });

  return { user, cookies, context, page };
}

/** A recipe for two of these foods, in grams, planned as a dinner `ahead` days from today. */
async function planDinner(
  { baseURL }: AIE2EStack,
  { user, cookies }: { user: { id: string }; cookies: SessionCookies },
  name: string,
  lines: Line[],
  ahead = 0
) {
  const recipeId = await seedRecipe(
    user.id,
    name,
    lines.map(([food]) => food),
    {
      recipeIngredients: lines.map(([ingredientName, amount], order) => ({
        ingredientName,
        ingredientId: null,
        amount,
        unit: "gram",
        systemUsed: "metric" as const,
        order,
      })),
    }
  );
  const day = new Date();

  day.setDate(day.getDate() + ahead);
  await callTrpc(baseURL, cookies, "calendar.createItem", {
    date: day.toLocaleDateString("en-CA"),
    slot: "Dinner",
    itemType: "recipe",
    recipeId,
  });
}

/** The household's groceries, as "food amount", in order. */
async function groceriesOf(stack: AIE2EStack, cookies: SessionCookies) {
  const { groceries } = await queryTrpc<{ groceries: GroceryDto[] }>(
    stack.baseURL,
    cookies,
    "groceries.list",
    undefined
  );

  return groceries
    .map(({ name, amount }) => `${name} ${Number(amount)}`)
    .sort((a, b) => a.localeCompare(b));
}

const panelOf = (page: Page) => page.getByRole("dialog", { name: "Add planned meals" });
const mealIn = (page: Page, name: string) =>
  panelOf(page).getByTestId("planned-meal").filter({ hasText: name });
const foodIn = (page: Page, name: string) =>
  panelOf(page).getByTestId("planned-food").filter({ hasText: name });
/** The visible checkbox: the input under it is hidden. */
const tick = '[data-slot="checkbox"]';

test("adds the week's meals from Groceries, takes them back, and never adds them twice", async ({
  browser,
  aiStack,
}) => {
  const stamp = Date.now();
  const stew = `Week Stew ${stamp}`;
  const curry = `Week Curry ${stamp}`;
  const [rice, peas, beans] = [`ricegrain ${stamp}`, `sweetpea ${stamp}`, `blackbean ${stamp}`];
  const me = await newcomer(browser, aiStack);
  const { page, cookies } = me;
  const groceries = () => groceriesOf(aiStack, cookies);
  const openPanel = () => page.getByRole("button", { name: "Planned meals" }).click();

  try {
    await planDinner(aiStack, me, stew, [
      [rice, 200],
      [peas, 100],
    ]);
    await planDinner(
      aiStack,
      me,
      curry,
      [
        [rice, 300],
        [beans, 150],
      ],
      1
    );
    await openGroceries(page);
    await openPanel();
    const panel = panelOf(page);

    await expect(panel.getByText("2 of 2 selected")).toBeVisible();

    // One line of one meal is left out, which the other view shows too.
    await mealIn(page, stew).getByRole("button", { name: stew }).click();
    await mealIn(page, stew).getByRole("button", { name: peas }).locator(tick).click();
    await panel.getByRole("tab", { name: "By groceries" }).click();
    await expect(panel.getByText("2 of 3 selected")).toBeVisible();
    await expect(foodIn(page, rice)).toContainText("500");

    // A food both meals use opens to an amount per meal.
    await foodIn(page, rice).getByRole("button", { name: rice }).click();
    await foodIn(page, rice).getByRole("textbox", { name: curry }).fill("400 g");
    await foodIn(page, rice).getByRole("textbox", { name: curry }).press("Enter");
    await expect(foodIn(page, rice)).toContainText("600");

    // Tapped twice, it adds once: a line for each meal, which follows that meal.
    await panel.getByRole("button", { name: "Add", exact: true }).dblclick();
    await expect(panel).toBeHidden();
    await expect.poll(groceries).toEqual([`${beans} 150`, `${rice} 200`, `${rice} 400`]);
    await expect(rowFor(page, beans)).toBeVisible();

    // Undo takes back all of it, and the meals start ticked again.
    await expect(page.getByText("Groceries added")).toBeVisible();
    await page.getByRole("button", { name: "Undo" }).click();
    await expect.poll(groceries).toEqual([]);
    await expect(rowFor(page, beans)).toHaveCount(0);
    await openPanel();
    await expect(panel.getByText("2 of 2 selected")).toBeVisible();

    // The server is slow to answer, and the panel is closed and opened again meanwhile.
    let answer = () => {};
    const slow = new Promise<void>((resolve) => (answer = resolve));

    await me.context.route(/groceries\.create/, async (route) => {
      await slow;
      await route.continue();
    });
    await panel.getByRole("button", { name: "Add", exact: true }).click();
    await page.keyboard.press("Escape");
    await expect(panel).toBeHidden();
    await openPanel();

    // Both count as added, so they can't be added twice, and the answer leaves the new panel open.
    await expect(panel.getByText("0 of 2 selected")).toBeVisible();
    await expect(mealIn(page, stew).getByText("Added", { exact: true })).toBeVisible();
    await expect(mealIn(page, curry).getByText("Added", { exact: true })).toBeVisible();
    await expect(panel.getByRole("button", { name: "Add", exact: true })).toBeDisabled();
    answer();
    const added = [`${beans} 150`, `${rice} 200`, `${rice} 300`, `${peas} 100`];

    await expect.poll(groceries).toEqual(added);

    await expect(page.getByText("Groceries added")).toBeVisible();
    await expect(panel.getByText("0 of 2 selected")).toBeVisible();

    // The same week again: both had their groceries, so nothing is ticked.
    await page.keyboard.press("Escape");
    await expect(panel).toBeHidden();
    await openPanel();
    await expect(panel.getByText("0 of 2 selected")).toBeVisible();
    await expect(mealIn(page, stew).getByText("Added", { exact: true })).toBeVisible();
    await expect(mealIn(page, curry).getByText("Added", { exact: true })).toBeVisible();
    await expect(panel.getByRole("button", { name: "Add", exact: true })).toBeDisabled();
    expect(await groceries()).toEqual(added);

    // A line ticked by itself, its meal left out, stays with its food as that is unticked and ticked.
    await mealIn(page, stew).locator(tick).click();
    await mealIn(page, curry).getByRole("button", { name: curry }).click();
    await mealIn(page, curry).getByRole("button", { name: rice }).locator(tick).click();
    await panel.getByRole("tab", { name: "By groceries" }).click();
    const both = foodIn(page, rice);

    await expect(both).toContainText("500");
    await both.locator(tick).click();
    await expect(both.getByRole("checkbox")).not.toBeChecked();
    await both.locator(tick).click();
    await expect(both.getByRole("checkbox")).toBeChecked();
    await expect(both).toContainText("500");
  } finally {
    await closeAndDelete([me.context], [me.user]);
  }
});

test("adds from the calendar on a phone, what is at home apart, for as many days as asked", async ({
  browser,
  aiStack,
}) => {
  const stamp = Date.now();
  const soup = `Phone Soup ${stamp}`;
  const roast = `Phone Roast ${stamp}`;
  const [leek, oil, salt] = [`leekstalk ${stamp}`, `rapeoil ${stamp}`, `seasalt ${stamp}`];
  const me = await newcomer(browser, aiStack, true);
  const { page, cookies } = me;
  /** What the server has the soup planned for. */
  const servings = async () => {
    const items = await queryTrpc<Array<{ recipeName: string | null; servings: number | null }>>(
      aiStack.baseURL,
      cookies,
      "calendar.listItems",
      { startISO: "2000-01-01", endISO: "2999-12-31" }
    );

    return items.find(({ recipeName }) => recipeName === soup)?.servings;
  };

  try {
    await planDinner(aiStack, me, soup, [
      [leek, 200],
      [oil, 20],
      [salt, 50],
    ]);
    await planDinner(aiStack, me, roast, [[leek, 100]], 7);
    // Enough oil for the soup, and too little salt.
    for (const [name, amount] of [
      [oil, 500],
      [salt, 10],
    ] as const) {
      await callTrpc(aiStack.baseURL, cookies, "pantry.add", {
        id: randomUUID(),
        name,
        amount,
        unit: "gram",
      });
    }
    await page.goto("/calendar");
    const cart = page.getByRole("button", { name: "Add to Groceries" });

    // An icon alone, though no plan is shared with this household.
    await expect.poll(async () => (await cart.boundingBox())?.width).toBeLessThan(44);
    await cart.click();
    const panel = panelOf(page);

    await expect(panel.getByText("1 of 1 selected")).toBeVisible();

    // An eighth day brings the roast in, and is remembered.
    await panel.getByRole("button", { name: "7 days" }).click();
    await page.getByRole("button", { name: "More days" }).click();
    await expect(panel.getByText("2 of 2 selected")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("button", { name: "More days" })).toBeHidden();
    await expect(panel.getByRole("button", { name: "8 days" })).toBeVisible();
    await mealIn(page, roast).locator(tick).click();
    await expect(panel.getByText("1 of 2 selected")).toBeVisible();

    // The opened soup shows what is at home apart: the oil unticked, the salt it is short of ticked.
    await mealIn(page, soup).getByRole("button", { name: soup }).click();
    const atHome = panel.getByTestId("meal-pantry-section");

    await expect(atHome.getByText("1 of 2 selected")).toBeVisible();
    await expect(atHome.getByRole("checkbox", { name: salt })).toBeChecked();
    await expect(atHome.getByRole("checkbox", { name: oil })).not.toBeChecked();

    // Twice the servings: twice the amounts, and the meal keeps them.
    await mealIn(page, soup).getByRole("button", { name: "Servings: 2" }).click();
    for (let more = 0; more < 2; more++) {
      await page.getByRole("button", { name: "More servings" }).click();
    }
    await page.keyboard.press("Escape");
    await expect(mealIn(page, soup).getByRole("button", { name: leek })).toContainText("400");
    // Saved on the meal by now, before anything is added.
    await expect.poll(servings).toBe(4);
    await panel.getByRole("button", { name: "Add", exact: true }).click();
    await expect(panel).toBeHidden();
    await expect.poll(() => groceriesOf(aiStack, cookies)).toEqual([`${leek} 400`, `${salt} 100`]);
    await expect(page.getByText("4 servings")).toBeVisible();

    await page.getByRole("button", { name: "Add to Groceries" }).click();
    await expect(panel.getByRole("button", { name: "8 days" })).toBeVisible();
    await expect(mealIn(page, soup).getByText("Added", { exact: true })).toBeVisible();

    // Changed again with nothing to add, the meal keeps it, and its groceries follow.
    await mealIn(page, soup).getByRole("button", { name: "Servings: 4" }).click();
    await page.getByRole("button", { name: "Fewer servings" }).click();
    await page.keyboard.press("Escape");
    await page.keyboard.press("Escape");
    await expect(panel).toBeHidden();
    await expect.poll(servings).toBe(3);
    await expect.poll(() => groceriesOf(aiStack, cookies)).toEqual([`${leek} 300`, `${salt} 75`]);
  } finally {
    await closeAndDelete([me.context], [me.user]);
  }
});
