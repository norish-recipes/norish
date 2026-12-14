/**
 * The Pantry page, in a browser.
 *
 * What a household member actually does: switches from the grocery list to
 * the Pantry, fills an empty one from the foods their recipes use, narrows
 * it, adds a catalogue food and a typed one; puts a kept food on the list,
 * sees it marked, and ticks it off in the shop; stops keeping a food, and takes one off
 * the groceries, from its pantry panel; and, adding a recipe, teaches the Pantry a staple with
 * Add to pantry. The real Norish server, database, Valkey, tRPC and realtime
 * are all in the path; nothing outbound is.
 */
import { randomUUID } from "node:crypto";
import type { Locator, Page, Request } from "@playwright/test";

import type { AIE2EStack } from "./fixture";
import { rowFor } from "../harness/groceries";
import { addTypedToPantry, openAddToPantry } from "../harness/pantry";
import { callTrpc } from "../harness/trpc";
import { seedRecipe } from "./cookbooks-support";
import { expect, test } from "./fixture";
import { resetCatalogueScenario } from "./ingredient-catalogue-support";
import {
  readGroceries,
  readPantryNames,
  seedStorePreference,
  toggleFilter,
} from "./pantry-support";

test.describe.configure({ mode: "serial" });

const RECIPE = "Pantry chicken";
const STORE = "Pantry Shop";

let page: Page;
let recipeId: string;
let storeId: string;
let stack: AIE2EStack;

test.beforeAll(async ({ browser, aiStack }) => {
  stack = aiStack;
  await resetCatalogueScenario();
  recipeId = await seedRecipe(RECIPE, ["olive oil", "chicken breast"]);
  await seedRecipe("Pantry pasta", ["olive oil", "garlic", "# For the sauce"]);
  storeId = await seedStorePreference(stack, STORE, "olive oil");

  const context = await browser.newContext({
    baseURL: aiStack.baseURL,
    storageState: { cookies: aiStack.ownerCookies, origins: [] },
  });

  page = await context.newPage();
});

test.afterAll(async () => {
  await page?.context().close();
});

/** A kept food's row on the Pantry page. */
function keptRow(name: string): Locator {
  return page.locator(`[data-pantry-ingredient="${name}"]`);
}

/** A food offered under "From your recipes". */
function suggestion(name: string): Locator {
  return page.locator(`[data-pantry-suggestion="${name}"]`);
}

/** The Pantry page, reached the way a member reaches it: from the list's switch. */
async function openPantry(): Promise<void> {
  await page.goto("/groceries");
  await page.getByRole("tab", { name: "Pantry" }).click();
  await expect(page).toHaveURL(/\/groceries\/pantry$/);
}

/** The recipe's add-to-groceries panel, opened from its ingredients card. */
async function openAddToGroceries(): Promise<Locator> {
  await page.goto(`/recipes/${recipeId}`);
  await page.getByRole("button", { name: "Add", exact: true }).first().click();

  const panel = page.getByRole("dialog", { name: "Add to Groceries" });

  await expect(panel).toBeVisible();
  await expect(panel.getByRole("checkbox", { name: "chicken breast" })).toBeVisible();

  return panel;
}

test("an empty Pantry offers the foods the household's recipes use, with their counts", async () => {
  await openPantry();

  await expect(page.getByTestId("pantry-empty")).toBeVisible();
  await expect(suggestion("olive oil")).toContainText("in 2 recipes");
  await expect(suggestion("garlic")).toContainText("in 1 recipe");
  await expect(suggestion("chicken breast")).toContainText("in 1 recipe");
  // A heading names no food, so it is never offered.
  await expect(page.locator("[data-pantry-suggestion]")).toHaveCount(3);
});

test("a suggestion added is kept, and leaves the suggestions", async () => {
  await suggestion("olive oil")
    .getByRole("button", { name: "Add olive oil to your pantry" })
    .click();

  await expect(keptRow("olive oil")).toBeVisible();
  await expect(suggestion("olive oil")).toHaveCount(0);
  await expect.poll(() => readPantryNames(stack)).toEqual(["olive oil"]);
});

test("the search field narrows the kept foods, and Add to pantry adds a picked or typed food", async () => {
  const search = page.getByTestId("pantry-search");

  await search.fill("gar");
  await expect(page.getByTestId("pantry-no-match")).toBeVisible();
  await search.fill("");

  const picking = await openAddToPantry(page);

  await picking.getByTestId("pantry-name").fill("gar");
  await picking
    .locator('[data-catalogue-food="garlic"]')
    .getByRole("button", { name: "Add garlic to your pantry" })
    .click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(keptRow("garlic")).toBeVisible();

  await search.fill("oli");
  await expect(keptRow("olive oil")).toBeVisible();
  await expect(keptRow("garlic")).toHaveCount(0);
  await search.fill("");

  await addTypedToPantry(page, "saffron");
  await expect(keptRow("saffron")).toBeVisible();
  await expect.poll(() => readPantryNames(stack)).toEqual(["garlic", "olive oil", "saffron"]);

  // A food already kept says so, is never offered as one to add, and Enter adds nothing.
  const again = await openAddToPantry(page);

  await again.getByTestId("pantry-name").fill("Olive oil");
  await expect(again.getByText("Already in your pantry")).toBeVisible();
  await expect(again.locator('[data-catalogue-food="olive oil"]')).toHaveCount(0);
  await again.getByTestId("pantry-name").press("Enter");
  await expect(again.getByTestId("add-pantry-ingredient")).toBeDisabled();
  await page.getByRole("button", { name: "Close panel" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect.poll(() => readPantryNames(stack)).toEqual(["garlic", "olive oil", "saffron"]);
});

test("the Library's pantry filter lists the recipes by how much is at home", async () => {
  const card = (name: string) => page.locator("[data-recipe-card]").filter({ hasText: name });

  await page.goto("/");
  await toggleFilter(page, "Ingredients at home");

  // Garlic and olive oil are kept, chicken breast is not; the heading names no food.
  await expect(card("Pantry pasta")).toContainText("100% of the ingredients at home");
  await expect(card(RECIPE)).toContainText("50% of the ingredients at home");

  const names = await page.locator("[data-recipe-card]").allInnerTexts();

  expect(names.findIndex((text) => text.includes("Pantry pasta"))).toBeLessThan(
    names.findIndex((text) => text.includes(RECIPE))
  );

  // The filter is stored; the later tests read the whole Library.
  await toggleFilter(page, "Reset");
  await expect(card(RECIPE)).not.toContainText("of the ingredients at home");
  // The next test starts where the one before this left off.
  await openPantry();
});

test("Put on the list files a grocery under its Store, and ticking it off is the restock", async () => {
  await keptRow("olive oil").getByRole("button", { name: "Add to groceries" }).click();

  await expect(keptRow("olive oil").getByTestId("on-the-list")).toBeVisible();
  await expect
    .poll(() => readGroceries(stack))
    .toEqual([{ name: "olive oil", storeId, isDone: false }]);

  await page.getByRole("tab", { name: "List" }).click();
  await expect(page).toHaveURL(/\/groceries$/);
  await page
    .locator('[data-grocery-name="olive oil"]')
    .first()
    .locator('[data-slot="checkbox"]')
    .first()
    .click();
  await expect
    .poll(() => readGroceries(stack))
    .toEqual([{ name: "olive oil", storeId, isDone: true }]);

  await page.getByRole("tab", { name: "Pantry" }).click();
  await expect(
    keptRow("olive oil").getByRole("button", { name: "Add to groceries" })
  ).toBeVisible();
});

/** A kept food's pantry panel, opened from its row. */
async function openFood(name: string): Promise<Locator> {
  await keptRow(name).getByRole("button", { name, exact: true }).click();

  const panel = page.getByRole("dialog", { name });

  await expect(panel.getByTestId("pantry-food-panel")).toBeVisible();

  return panel;
}

test("a kept food's panel takes it out of the Pantry with Remove and Save", async () => {
  const panel = await openFood("saffron");
  const row = panel.getByTestId("pantry-food-keep");

  await expect(row).toContainText("In your pantry");
  await expect(panel.getByTestId("pantry-food-save")).toBeDisabled();
  await row.getByRole("button", { name: "Remove" }).click();
  await expect(row).toContainText("Not in your pantry");
  // Remove only changes the panel: nothing happens until Save.
  await expect.poll(() => readPantryNames(stack)).toEqual(["garlic", "olive oil", "saffron"]);
  await panel.getByTestId("pantry-food-save").click();
  await expect.poll(() => readPantryNames(stack)).toEqual(["garlic", "olive oil"]);
  await expect(keptRow("saffron")).toHaveCount(0);
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("closing a panel after Remove changes nothing", async () => {
  const panel = await openFood("garlic");

  await panel.getByTestId("pantry-food-keep").getByRole("button", { name: "Remove" }).click();
  await page.getByRole("button", { name: "Close panel" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(keptRow("garlic")).toBeVisible();
  await expect.poll(() => readPantryNames(stack)).toEqual(["garlic", "olive oil"]);

  // The next opening starts from what is kept, not from the thrown-away draft.
  const reopened = await openFood("garlic");

  await expect(reopened.getByTestId("pantry-food-keep")).toContainText("In your pantry");
  await page.getByRole("button", { name: "Close panel" }).click();
});

test("Remove on groceries and Save clears every unchecked line of the food", async () => {
  const unchecked = async () =>
    (await readGroceries(stack)).filter((g) => !g.isDone && g.name === "chicken breast");
  // A recipe's line from its add panel, and a typed one that stays apart from it.
  const added = await openAddToGroceries();

  await added.getByRole("button", { name: "Add", exact: true }).click();
  await expect(page.getByRole("dialog", { name: "Add to Groceries" })).toHaveCount(0);
  await callTrpc(stack.baseURL, stack.ownerCookies, "groceries.create", [
    { id: randomUUID(), name: "chicken breast", unit: "kg", amount: 1 },
  ]);
  await expect.poll(unchecked).toHaveLength(2);

  await openPantry();
  await addTypedToPantry(page, "chicken breast");
  await expect(keptRow("chicken breast")).toBeVisible();

  const panel = await openFood("chicken breast");
  const row = panel.getByTestId("pantry-food-groceries");

  await expect(row).toContainText("In groceries");
  await row.getByRole("button", { name: "Remove" }).click();
  await expect(row).toContainText("Not in groceries");
  await panel.getByTestId("pantry-food-save").click();

  await expect.poll(unchecked).toHaveLength(0);
  // The Pantry row stays, and nothing marks it in groceries any more.
  await expect(keptRow("chicken breast")).toBeVisible();
  await expect(keptRow("chicken breast").getByTestId("on-the-list")).toHaveCount(0);

  // The next test teaches the Pantry this food itself.
  const again = await openFood("chicken breast");

  await again.getByTestId("pantry-food-keep").getByRole("button", { name: "Remove" }).click();
  await again.getByTestId("pantry-food-save").click();
  await expect.poll(() => readPantryNames(stack)).toEqual(["garlic", "olive oil"]);
});

test("Add on groceries and Save puts exactly one line of the food on the list", async () => {
  const lines = async () => (await readGroceries(stack)).filter((g) => g.name === "garlic");
  const panel = await openFood("garlic");
  const row = panel.getByTestId("pantry-food-groceries");

  await expect(row).toContainText("Not in groceries");
  await row.getByRole("button", { name: "Add" }).click();
  await panel.getByTestId("pantry-food-save").dblclick();
  await expect(page.getByRole("dialog")).toHaveCount(0);

  await expect.poll(lines).toHaveLength(1);
  await expect(keptRow("garlic").getByTestId("on-the-list")).toBeVisible();
  expect(await lines()).toHaveLength(1);

  // The next test starts with garlic off the list again.
  const again = await openFood("garlic");

  await again.getByTestId("pantry-food-groceries").getByRole("button", { name: "Remove" }).click();
  await again.getByTestId("pantry-food-save").click();
  await expect.poll(async () => (await lines()).filter((g) => !g.isDone)).toHaveLength(0);
});

test("adding a recipe teaches the Pantry a staple, and a kept line on the list says so", async () => {
  await openPantry();
  await keptRow("olive oil").getByRole("button", { name: "Add to groceries" }).click();
  await expect(keptRow("olive oil").getByTestId("on-the-list")).toBeVisible();

  const panel = await openAddToGroceries();
  const held = panel.getByTestId("pantry-section");

  await expect(held.getByTestId("on-the-list")).toHaveCount(1);

  await panel.getByRole("button", { name: "Add to pantry", exact: true }).click();
  await expect(held.getByRole("checkbox", { name: "chicken breast" })).not.toBeChecked();
  await expect(panel.getByTestId("to-buy-section")).toHaveCount(0);
  await expect
    .poll(() => readPantryNames(stack))
    .toEqual(["chicken breast", "garlic", "olive oil"]);
});

test("a switch loads no page; a first switch to the Pantry reads it once; the views and switches after it read nothing realtime keeps current nor config", async () => {
  // The list's reads, and the Pantry's, which the subscriptions keep current while mounted.
  const keptCurrent = [
    "groceries.list",
    "stores.list",
    "stores.groceryPrices",
    "stores.aisleLinks",
    "pantry.entries",
  ];
  const reads: string[] = [];
  const pageLoads: string[] = [];
  const noteRead = (request: Request) => {
    const { pathname } = new URL(request.url());
    const headers = request.headers();

    // The switch only rewrites the address: no document, and no RSC beyond a link's prefetch.
    if (
      request.isNavigationRequest() ||
      (headers.rsc === "1" && !headers["next-router-prefetch"])
    ) {
      pageLoads.push(pathname);
    }

    if (!pathname.includes("/api/trpc/")) return;
    const procedures = pathname.slice(pathname.lastIndexOf("/") + 1).split(",");

    // Reference data, which the config subscription keeps current too.
    reads.push(
      ...procedures.filter((read) => keptCurrent.includes(read) || read.startsWith("config."))
    );
  };
  const showsView = (view: string) =>
    expect(page.locator(`[data-grocery-view="${view}"]`).first()).toBeAttached();

  // The Cache Warmer reads the Pantry too, before or after this listens, by when it tops up:
  // it runs only in the tab holding the leader lock, so held here every read is the page's.
  await page.addInitScript(() => {
    void navigator.locks.request("norish-outbox-replay", () => new Promise(() => {}));
  });
  await page.goto("/groceries");
  // A tick, so the list is no longer the copy the server sent with the page.
  await rowFor(page, "olive oil", { visible: true })
    .locator('[data-slot="checkbox"]')
    .first()
    .click();
  await expect
    .poll(() => readGroceries(stack))
    .not.toContainEqual(expect.objectContaining({ name: "olive oil", isDone: false }));

  page.on("request", noteRead);
  await page.getByRole("button", { name: "View Mode" }).click();
  await page.getByRole("menuitem", { name: "By Recipe" }).click();
  await showsView("recipe");
  await page.getByRole("button", { name: "View Mode" }).click();
  await page.getByRole("menuitem", { name: "By Store" }).click();
  await showsView("store");
  // A full load of the list seeds only the list, so the Pantry is read on its first visit.
  await page.getByRole("tab", { name: "Pantry" }).click();
  await expect(keptRow("olive oil")).toBeVisible();
  await page.getByRole("tab", { name: "List" }).click();
  await showsView("store");
  await page.getByRole("tab", { name: "Pantry" }).click();
  await expect(keptRow("olive oil")).toBeVisible();
  await page.getByRole("tab", { name: "List" }).click();
  await showsView("store");
  // Long enough for a read on mount, were there one, to have gone out.
  await page.waitForTimeout(1_000);
  page.off("request", noteRead);

  expect(reads).toEqual(["pantry.entries"]);
  expect(pageLoads).toEqual([]);
});
