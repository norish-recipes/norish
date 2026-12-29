/** Add planned meals with the backend down: from what the browser holds, Queued, and stored once. */
import { randomUUID } from "node:crypto";

import type { GroceryDto } from "@norish/shared/contracts";

import { userIdOf } from "../harness/accounts";
import { signIn } from "../harness/auth";
import { openGroceries, rowFor } from "../harness/groceries";
import { seedRecipe } from "../harness/recipes";
import { callTrpc, queryTrpc } from "../harness/trpc";
import { expect, persistedReadsHold, readOutbox, test, USER_A } from "./fixture";

type Planned = { id: string; recipeName: string | null; servings: number | null; version: number };

for (const backend of ["stopped", "unresponsive"] as const) {
  test(`adds planned meals with the backend ${backend}, and the server holds them once`, async ({
    browser,
    offlineHarness,
  }) => {
    const { baseURL } = offlineHarness;
    // A profile of its own, which never opened the panel: one that did answers from what it read then.
    const context = await browser.newContext({ baseURL, serviceWorkers: "allow" });
    const page = await context.newPage();
    const stamp = Date.now();
    const [stew, curry, pie] = [`Offline Stew ${stamp}`, `Offline Curry ${stamp}`, `Pie ${stamp}`];
    const [leek, rice] = [`leekstalk ${stamp}`, `ricegrain ${stamp}`];
    const pieId = randomUUID();

    await offlineHarness.transition("live");
    const cookies = await signIn(baseURL, USER_A);
    const userId = await userIdOf(USER_A);
    /** A recipe for two of one food, in grams, planned as today's dinner. */
    const plan = async (name: string, food: string, amount: number, id = randomUUID()) => {
      await seedRecipe(userId, name, [food], {
        id,
        recipeIngredients: [
          { ingredientName: food, ingredientId: null, amount, unit: "gram", order: 0 },
        ],
      });
      await callTrpc(baseURL, cookies, "calendar.createItem", {
        date: new Date().toLocaleDateString("en-CA"),
        slot: "Dinner",
        itemType: "recipe",
        recipeId: id,
      });
    };
    const planned = async () => {
      const items = await queryTrpc<Planned[]>(baseURL, cookies, "calendar.listItems", {
        startISO: "2000-01-01",
        endISO: "2999-12-31",
      });

      return items.filter(({ recipeName }) => recipeName?.endsWith(String(stamp)));
    };
    const groceries = async () => {
      const list = await queryTrpc<{ groceries: GroceryDto[] }>(
        baseURL,
        cookies,
        "groceries.list",
        undefined
      );

      return list.groceries.filter(({ name }) => name?.endsWith(String(stamp)));
    };
    const amounts = async () =>
      (await groceries())
        .map(({ name, amount }) => `${name} ${Number(amount)}`)
        .sort((a, b) => a.localeCompare(b));

    await context.addCookies(cookies);
    await plan(stew, leek, 200);
    await plan(curry, rice, 300);
    await page.goto("/calendar");
    await page.waitForFunction(() => navigator.serviceWorker?.controller != null, undefined, {
      timeout: 60_000,
    });
    await expect(page.getByText(stew).first()).toBeVisible();
    await expect.poll(() => persistedReadsHold(page, stew, leek, curry, rice)).toBe(true);
    // Planned since, a recipe this browser hears of on the calendar and never gets to read.
    const isPie = (url: URL) => url.href.includes(pieId);

    await context.route(isPie, (route) => route.abort());
    await plan(pie, `butter ${stamp}`, 100, pieId);
    await expect(page.getByText(pie).first()).toBeVisible();
    await expect.poll(() => persistedReadsHold(page, pie)).toBe(true);

    await offlineHarness.transition(backend);
    await openGroceries(page);
    const openPanel = () => page.getByRole("button", { name: "Planned meals" }).click();
    const panel = page.getByRole("dialog", { name: "Add planned meals" });
    const meal = (name: string) => panel.getByTestId("planned-meal").filter({ hasText: name });
    const add = panel.getByRole("button", { name: "Add", exact: true });

    await openPanel();
    await expect(meal(pie).getByText("Can't read this recipe")).toBeVisible();
    await expect(panel.getByText("2 of 2 selected")).toBeVisible();
    // Twice the servings of one, which the meal keeps.
    await meal(stew).getByRole("button", { name: "Servings: 2" }).click();
    for (let more = 0; more < 2; more++) {
      await page.getByRole("button", { name: "More servings" }).click();
    }
    await page.keyboard.press("Escape");
    await add.click();
    // Nobody waits for a send that hangs.
    await expect(panel).toBeHidden({ timeout: 5_000 });
    await expect(page.getByText("Groceries added")).toBeVisible();
    await expect(page.getByRole("button", { name: "Undo" })).toHaveCount(0);
    await expect(rowFor(page, leek)).toContainText("400");
    await expect(rowFor(page, rice)).toContainText("300");
    // Each is Queued once its send failed, the servings first.
    await expect
      .poll(async () => (await readOutbox(page)).map(({ path }) => path), { timeout: 60_000 })
      .toEqual(["calendar.editItem", "groceries.create"]);

    await openPanel();
    await expect(meal(stew).getByText("Added", { exact: true })).toBeVisible();
    await expect(meal(curry).getByText("Added", { exact: true })).toBeVisible();
    await expect(add).toBeDisabled();

    await offlineHarness.transition("live");
    await expect.poll(() => readOutbox(page), { timeout: 60_000 }).toHaveLength(0);
    const held = [`${leek} 400`, `${rice} 300`];

    expect(await amounts()).toEqual(held);
    expect((await planned()).find(({ recipeName }) => recipeName === stew)?.servings).toBe(4);
    await openGroceries(page);
    await expect(page.locator(`[data-grocery-name="${leek}"]`)).toHaveCount(1);
    await openPanel();
    await expect(meal(stew).getByText("Added", { exact: true })).toBeVisible();
    expect(await amounts()).toEqual(held);

    // The specs after this one share its household.
    await context.close();
    for (const { id, version } of await planned()) {
      await callTrpc(baseURL, cookies, "calendar.deleteItem", { itemId: id, version });
    }
    expect(await amounts()).toEqual([]);
  });
}
