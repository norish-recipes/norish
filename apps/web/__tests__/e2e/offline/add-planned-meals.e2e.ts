/** Add planned meals with the backend down: from what the browser holds, Queued, and stored once. */
import { randomUUID } from "node:crypto";
import type { Route } from "@playwright/test";

import type { GroceryDto } from "@norish/shared/contracts";

import { userIdOf } from "../harness/accounts";
import { signIn } from "../harness/auth";
import { openGroceries, rowFor } from "../harness/groceries";
import { seedRecipe } from "../harness/recipes";
import { callTrpc, queryTrpc } from "../harness/trpc";
import { expect, persistedReadsHold, readOutbox, test, USER_A } from "./fixture";

type Planned = { id: string; recipeName: string | null; servings: number | null; version: number };

// "silent" leaves the socket up and answers no request: the app is still Live as the panel opens.
for (const backend of ["stopped", "unresponsive", "silent"] as const) {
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

    const unanswered: Route[] = [];
    const isApi = /\/api\//;

    if (backend === "silent") {
      await openGroceries(page);
      await context.route(isApi, (route) => void unanswered.push(route));
    } else {
      await offlineHarness.transition(backend);
      await openGroceries(page);
    }
    const openPanel = () => page.getByRole("button", { name: "Planned meals" }).click();
    const panel = page.getByRole("dialog", { name: "Add planned meals" });
    const meal = (name: string) => panel.getByTestId("planned-meal").filter({ hasText: name });
    const add = panel.getByRole("button", { name: "Add", exact: true });

    await openPanel();
    // Held data is enough within about the five seconds a probe is given.
    await expect(panel.getByText("2 of 2 selected")).toBeVisible({ timeout: 8_000 });
    await expect(meal(pie).getByText("Can't read this recipe")).toBeVisible();
    // Twice the servings of one, which the meal keeps.
    await meal(stew).getByRole("button", { name: "Servings: 2" }).click();
    for (let more = 0; more < 2; more++) {
      await page.getByRole("button", { name: "More servings" }).click();
    }
    await page.keyboard.press("Escape");
    await panel.getByRole("tab", { name: "By groceries" }).click();
    const food = (name: string) => panel.getByTestId("planned-food").filter({ hasText: name });
    const riceTick = food(rice).locator('[data-slot="checkbox"]');

    await expect(food(leek)).toContainText("400");
    await riceTick.click();
    await expect(panel.getByText("1 of 2 selected")).toBeVisible();
    await riceTick.click();
    await add.click();
    // Nobody waits for a send that hangs, and what it says is stored by then, the servings first.
    await expect(page.getByText("Groceries added")).toBeVisible({ timeout: 5_000 });
    expect((await readOutbox(page)).map(({ path }) => path)).toEqual([
      "calendar.editItem",
      "groceries.create",
    ]);
    await expect(panel).toBeHidden();
    await expect(page.getByRole("button", { name: "Undo" })).toHaveCount(0);
    if (backend === "unresponsive") await page.reload();
    await expect(rowFor(page, leek)).toContainText("400");
    await expect(rowFor(page, rice)).toContainText("300");

    await openPanel();
    await expect(meal(stew).getByText("Added", { exact: true })).toBeVisible();
    await expect(meal(curry).getByText("Added", { exact: true })).toBeVisible();
    await expect(add).toBeDisabled();

    await context.unroute(isApi);
    // Reads share a request, so one held back for the pie would take the panel's own down with it.
    await context.unroute(isPie);
    await Promise.allSettled(unanswered.map((route) => route.abort()));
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
