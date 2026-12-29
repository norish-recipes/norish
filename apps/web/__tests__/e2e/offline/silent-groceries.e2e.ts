/** A line added on the Groceries page while the server is silent: stored, and on the server once. */
import type { Route } from "@playwright/test";

import type { GroceryDto } from "@norish/shared/contracts";

import { signIn } from "../harness/auth";
import { closePanel, openGroceries, rowFor } from "../harness/groceries";
import { callTrpc, queryTrpc } from "../harness/trpc";
import { expect, readOutbox, test, USER_A } from "./fixture";

test("holds a line whose answer was lost once, and none deleted before it was stored", async ({
  browser,
  offlineHarness,
}) => {
  const { baseURL } = offlineHarness;

  await offlineHarness.transition("live");
  const cookies = await signIn(baseURL, USER_A);
  const context = await browser.newContext({ baseURL, serviceWorkers: "allow" });
  const page = await context.newPage();
  const stamp = Date.now();
  const [milk, eggs] = [`milkjug ${stamp}`, `eggbox ${stamp}`];
  const listed = async () =>
    (
      await queryTrpc<{ groceries: GroceryDto[] }>(baseURL, cookies, "groceries.list", undefined)
    ).groceries.filter(({ name }) => name?.endsWith(String(stamp)));
  const add = async (text: string) => {
    await page.getByRole("button", { name: "Add Item" }).click();
    await page.getByPlaceholder("e.g., 2 lbs chicken breast").fill(text);
    await page.getByRole("button", { name: "Add", exact: true }).click();
    await closePanel(page);
  };

  await context.addCookies(cookies);
  await openGroceries(page);
  const unanswered: Route[] = [];
  const isApi = /\/api\//;

  // The server takes the milk in, but its answer never arrives; nothing after it gets through.
  await context.route(isApi, async (route) => {
    unanswered.push(route);
    if (route.request().postData()?.includes(milk)) await route.fetch();
  });
  await add(`2 ${milk}`);
  await expect.poll(listed).toMatchObject([{ name: milk }]);
  await add(`3 ${eggs}`);
  await rowFor(page, eggs).click();
  await page.getByRole("button", { name: "Delete", exact: true }).click();
  await expect(rowFor(page, eggs)).toHaveCount(0);
  // The milk hangs for the twenty seconds a send may take; the probe that follows says Offline within
  // five more, and the rest is stored then.
  await expect
    .poll(async () => (await readOutbox(page)).map(({ path }) => path), { timeout: 35_000 })
    .toEqual(["groceries.create", "groceries.create", "groceries.delete"]);

  await context.unroute(isApi);
  await Promise.allSettled(unanswered.map((route) => route.abort()));
  await expect.poll(() => readOutbox(page), { timeout: 60_000 }).toHaveLength(0);
  const held = await listed();

  expect(held.map(({ name, amount }) => [name, Number(amount)])).toEqual([[milk, 2]]);
  await expect(rowFor(page, milk)).toBeVisible();
  await expect(rowFor(page, eggs)).toHaveCount(0);

  // The specs after this one share its household.
  await context.close();
  await callTrpc(baseURL, cookies, "groceries.delete", {
    groceries: held.map(({ id, version }) => ({ id, version })),
  });
});
