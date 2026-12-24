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
import path from "node:path";
import type { Locator, Page, Request } from "@playwright/test";

import type { PantryIngredientDto } from "@norish/shared/contracts/dto/pantry";
import { saveOpenFoodFactsProduct } from "@norish/db/repositories/barcodes";
import { coverToView } from "@norish/shared/lib/scan-frame";

import type { AIE2EStack } from "./fixture";
import { barcodeRecording, cameraBrowser, CODE_SHARE } from "../harness/barcode-camera";
import { IPHONE_USER_AGENT } from "../harness/device-preferences";
import { goOffline } from "../harness/go-offline";
import { rowFor } from "../harness/groceries";
import { addTypedToPantry, openAddToPantry, typeExpiryDate } from "../harness/pantry";
import { callTrpc, queryTrpc } from "../harness/trpc";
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

const PHOTO = path.join(import.meta.dirname, "fixtures", "supplied-photo.jpg");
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

/** A food's row on the Add panel's "to add" list. */
function toAdd(panel: Locator, name: string): Locator {
  return panel.locator(`[data-pantry-to-add="${name}"]`);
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

test("a suggestion's + opens Add to pantry with the food on its list, and Add keeps it", async () => {
  await suggestion("olive oil")
    .getByRole("button", { name: "Add olive oil to your pantry" })
    .click();

  const panel = page.getByRole("dialog", { name: "Add to pantry" });

  await expect(toAdd(panel, "olive oil")).toBeVisible();
  expect(await readPantryNames(stack)).toEqual([]);
  await panel.getByTestId("add-pantry-ingredient").click();
  await expect(page.getByRole("dialog")).toHaveCount(0);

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
  // The food waits on the list, and the field is empty again, until Add.
  await expect(toAdd(picking, "garlic")).toBeVisible();
  await expect(picking.getByTestId("pantry-name")).toHaveValue("");
  await picking.getByTestId("add-pantry-ingredient").click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(keptRow("garlic")).toBeVisible();

  await search.fill("oli");
  await expect(keptRow("olive oil")).toBeVisible();
  await expect(keptRow("garlic")).toHaveCount(0);
  await search.fill("");

  await addTypedToPantry(page, "saffron");
  await expect(keptRow("saffron")).toBeVisible();
  await expect.poll(() => readPantryNames(stack)).toEqual(["garlic", "olive oil", "saffron"]);

  // A food already kept is a tile like any other, and typed plain Enter adds nothing.
  const again = await openAddToPantry(page);

  await again.getByTestId("pantry-name").fill("Olive oil");
  await expect(again.locator('[data-kept-food="olive oil"]')).toBeVisible();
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

test.describe("the Add screen", () => {
  const entries = () =>
    callTrpc<PantryIngredientDto[]>(stack.baseURL, stack.ownerCookies, "pantry.entries");

  test.beforeAll(async () => {
    await seedRecipe("Pantry soup", ["leek", "celery", "parsnip"]);
  });

  test.beforeEach(async () => {
    await openPantry();
  });

  test("Enter while the closing panel animates out adds nothing", async () => {
    const panel = await openAddToPantry(page);

    await panel.getByRole("button", { name: "Add leek to your pantry" }).click();
    await expect(toAdd(panel, "leek")).toBeVisible();
    await panel.getByTestId("pantry-name").focus();
    await page.keyboard.press("Escape");
    await page.keyboard.press("Enter");
    await expect(page.getByRole("dialog")).toHaveCount(0);
    // An add that did go out has answered by now.
    await page.waitForTimeout(1_000);
    expect(await readPantryNames(stack)).not.toContain("leek");
  });

  test("a + puts a food on the list, its check takes it off, and only Add keeps it", async () => {
    const panel = await openAddToPantry(page);
    const add = panel.getByTestId("add-pantry-ingredient");
    const tile = panel.locator('[data-pantry-suggestion="leek"]');

    await expect(add).toBeDisabled();
    await tile.getByRole("button", { name: "Add leek to your pantry" }).click();
    await expect(toAdd(panel, "leek")).toBeVisible();
    await tile.getByRole("button", { name: "Don't add leek" }).click();
    await expect(toAdd(panel, "leek")).toHaveCount(0);
    await expect(add).toBeDisabled();

    await tile.getByRole("button", { name: "Add leek to your pantry" }).click();
    expect(await readPantryNames(stack)).not.toContain("leek");
    await add.click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect.poll(() => readPantryNames(stack)).toContain("leek");
  });

  test("a tile's step takes an amount and a date; Back leaves the list as it was", async () => {
    const tomorrow = new Date(Date.now() + 86_400_000);

    const panel = await openAddToPantry(page);
    const open = () =>
      panel.getByRole("button", { name: "Add celery with an amount or date" }).click();
    const step = page.getByRole("dialog", { name: "celery" });

    await open();
    await step.getByLabel("Amount").fill("9");
    await step.getByRole("button", { name: "Back" }).click();
    await expect(panel.getByTestId("pantry-name")).toBeFocused();
    await expect(toAdd(panel, "celery")).toHaveCount(0);

    await open();
    await expect(step.getByLabel("Amount")).toHaveValue("");
    await step.getByLabel("Amount").fill("3");
    await typeExpiryDate(step, tomorrow);
    await step.getByRole("button", { name: "Done" }).click();
    await expect(toAdd(panel, "celery")).toContainText("3×");

    // The row opens the same step, filled with what it holds.
    await toAdd(panel, "celery")
      .getByRole("button", { name: /^Edit celery/ })
      .click();
    await expect(step.getByLabel("Amount")).toHaveValue("3");
    await step.getByLabel("Amount").fill("4");
    await step.getByRole("button", { name: "Done" }).click();
    await panel.getByTestId("add-pantry-ingredient").click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect
      .poll(async () => (await entries()).find((entry) => entry.name === "celery"))
      .toMatchObject({ amount: 4, expiryDate: tomorrow.toISOString().slice(0, 10) });
  });

  test("a row's Change takes another food, starting from a typed name, and keeps its amount", async () => {
    const extra = " best before friday";
    const panel = await openAddToPantry(page);
    const change = async (name: string) => {
      await toAdd(panel, name)
        .getByRole("button", { name: new RegExp(`^Edit ${name}`) })
        .click();
      await page.getByRole("dialog", { name }).getByRole("button", { name: "Change" }).click();

      return page
        .getByRole("dialog", { name: "Which food is this?" })
        .getByTestId("pantry-scan-food");
    };

    await panel.getByRole("button", { name: "Add parsnip with an amount or date" }).click();
    await page.getByRole("dialog", { name: "parsnip" }).getByLabel("Amount").fill("2");
    await page
      .getByRole("dialog", { name: "parsnip" })
      .getByRole("button", { name: "Done" })
      .click();

    // A known food's field starts empty; a typed name's starts with it, for words to be deleted.
    const known = await change("parsnip");

    await expect(known).toHaveValue("");
    await known.fill(`kefir${extra}`);
    await page.getByRole("dialog").getByRole("button", { name: "Done" }).click();
    const typed = await change(`kefir${extra}`);

    await expect(typed).toHaveValue(`kefir${extra}`);
    await typed.press("End");
    for (let k = 0; k < extra.length; k++) await typed.press("Backspace");
    await page.getByRole("dialog").getByRole("button", { name: "Done" }).click();
    await expect(toAdd(panel, "kefir")).toContainText("2×");
    await panel.getByTestId("add-pantry-ingredient").click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect
      .poll(async () => (await entries()).find((entry) => entry.name.startsWith("kefir")))
      .toMatchObject({ name: "kefir", amount: 2 });
  });

  test("a food already kept is added again with an amount from its tile", async () => {
    const panel = await openAddToPantry(page);

    await panel.getByTestId("pantry-name").fill("2 leek");
    await panel
      .locator('[data-kept-food="leek"]')
      .getByRole("button", { name: "Add leek with an amount or date" })
      .click();
    const step = page.getByRole("dialog", { name: "leek" });

    await expect(step.getByLabel("Amount")).toHaveValue("2");
    await step.getByRole("button", { name: "Done" }).click();
    await panel.getByTestId("add-pantry-ingredient").click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect
      .poll(async () => (await entries()).filter((e) => e.name === "leek").map((e) => e.amount))
      .toContain(2);
  });

  test("a tap under the Pantry's grid opens Add to pantry at the food's step", async () => {
    await page.getByRole("button", { name: "From your recipes" }).click();
    await page.getByRole("button", { name: "Add parsnip with an amount or date" }).click();

    const step = page.getByRole("dialog", { name: "parsnip" });

    await expect(step.getByTestId("pantry-entry-step")).toBeVisible();
    await page.getByRole("button", { name: "Close panel" }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    expect(await readPantryNames(stack)).not.toContain("parsnip");
  });

  test("Add on the list closes the panel, which has no Add multiple switch", async () => {
    const panel = await openAddToPantry(page);
    const field = panel.getByTestId("pantry-name");

    await expect(panel.getByRole("switch", { name: "Add multiple" })).toHaveCount(0);
    await field.fill("5 quince");
    await field.press("Enter");
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect.poll(() => readPantryNames(stack)).toContain("quince");
  });

  test("a food nothing matches has a tile of its own, as typed", async () => {
    const panel = await openAddToPantry(page);

    await panel.getByTestId("pantry-name").fill("2 zorbleberry");
    const tile = panel.locator('[data-typed-food="zorbleberry"]');

    await expect(tile).toContainText("Add as typed");
    await tile.getByRole("button", { name: "Add zorbleberry to your pantry" }).click();
    await expect(toAdd(panel, "zorbleberry")).toContainText("2×");
    await panel.getByTestId("add-pantry-ingredient").click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect.poll(() => readPantryNames(stack)).toContain("zorbleberry");
  });

  test("the keyboard alone opens, picks, gives an amount and adds", async () => {
    const add = page.getByTestId("add-to-pantry");

    await add.focus();
    await page.keyboard.press("Enter");

    const panel = page.getByRole("dialog", { name: "Add to pantry" });
    const tile = panel.locator('[data-pantry-suggestion="parsnip"]');

    await expect(panel.getByTestId("pantry-name")).toBeFocused();
    await tile.getByRole("button", { name: "Add parsnip to your pantry" }).press("Enter");
    await expect(tile.getByRole("button", { name: "Don't add parsnip" })).toBeFocused();
    await tile.getByRole("button", { name: "Add parsnip with an amount or date" }).press("Enter");

    const step = page.getByRole("dialog", { name: "parsnip" });

    await step.getByLabel("Amount").fill("7");
    await step.getByRole("button", { name: "Done" }).press("Enter");
    await expect(panel.getByTestId("pantry-name")).toBeFocused();
    await panel.getByTestId("add-pantry-ingredient").press("Enter");
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect
      .poll(async () => (await entries()).find((e) => e.name === "parsnip" && e.amount === 7))
      .toBeDefined();
  });

  test("offline there are no suggestions, and a typed food is still added", async ({ browser }) => {
    // Its own page: the shared one holds the lock the outbox replays under.
    const context = await browser.newContext({
      baseURL: stack.baseURL,
      storageState: { cookies: stack.ownerCookies, origins: [] },
    });
    const away = await context.newPage();

    try {
      await away.goto("/groceries/pantry");
      await expect(away.locator('[data-pantry-ingredient="leek"]')).toBeVisible();
      await goOffline(away);

      const panel = await openAddToPantry(away);

      await expect(panel.getByTestId("pantry-suggestions")).toHaveCount(0);
      await panel.getByTestId("pantry-name").fill("2 damson");
      await panel.getByTestId("add-pantry-ingredient").click();
      await expect(away.getByRole("dialog")).toHaveCount(0);
      await expect(away.locator('[data-pantry-ingredient="damson"]')).toContainText("2×");
      await context.setOffline(false);
      await expect.poll(() => readPantryNames(stack), { timeout: 30_000 }).toContain("damson");
    } finally {
      await context.close();
    }
  });
});

test.describe("scanning", () => {
  /** A pack Open Food Facts already answered on this instance, so no test asks it: 1 l of milk. */
  const MILK = "8718907412308";
  /** A pack whose kept answer names no food, so the scan asks. */
  const UNKNOWN = "5410188031300";
  /** A pack Open Food Facts answered as butter, which the household re-teaches. */
  const RELABELLED = "4006381333931";
  const entries = () =>
    callTrpc<PantryIngredientDto[]>(stack.baseURL, stack.ownerCookies, "pantry.entries");
  /** How much milk is kept, in litres: an add without a date folds into its entry. */
  const milkKept = async () =>
    (await entries())
      .filter((entry) => entry.name === "milk")
      .reduce((sum, entry) => sum + (entry.amount ?? 0), 0);

  test.beforeAll(async () => {
    await saveOpenFoodFactsProduct({
      code: MILK,
      productName: "milk",
      quantity: 1,
      quantityUnit: "l",
      ingredientTags: [],
    });
    await saveOpenFoodFactsProduct({
      code: RELABELLED,
      productName: "butter",
      quantity: 250,
      quantityUnit: "g",
      ingredientTags: [],
    });
    await saveOpenFoodFactsProduct({
      code: UNKNOWN,
      productName: null,
      quantity: null,
      quantityUnit: null,
      ingredientTags: [],
    });
  });

  /** The Pantry in a browser whose camera plays `steps`; the wasm reader stands in for a native
   * BarcodeDetector, so every machine runs the same one. */
  async function withCamera(
    playwright: { chromium: import("@playwright/test").BrowserType },
    steps: Parameters<typeof barcodeRecording>[0],
    run: (scanner: Page) => Promise<void>,
    phone = false
  ): Promise<void> {
    const browser = await cameraBrowser(playwright.chromium, barcodeRecording(steps));

    try {
      const context = await browser.newContext({
        baseURL: stack.baseURL,
        storageState: { cookies: stack.ownerCookies, origins: [] },
        ...(phone && {
          viewport: { width: 390, height: 844 },
          userAgent: IPHONE_USER_AGENT,
          hasTouch: true,
          colorScheme: "light" as const,
        }),
      });

      await context.addInitScript(() => {
        delete (globalThis as { BarcodeDetector?: unknown }).BarcodeDetector;
      });
      const scanner = await context.newPage();

      await scanner.goto("/groceries/pantry");
      await run(scanner);
    } finally {
      await browser.close();
    }
  }

  /** Opens the scanner from Add to pantry, then sets Add multiple as asked: a recording that wants
   * it on starts blank, as each opening plays the camera from its start. */
  async function openScanner(scanner: Page, another: boolean, phone = false): Promise<Locator> {
    // A phone has the floating pill instead of the button beside the field.
    if (phone) await scanner.getByRole("button", { name: "Add to pantry" }).click();
    const panel = phone
      ? scanner.getByRole("dialog", { name: "Add to pantry" })
      : await openAddToPantry(scanner);

    await panel.getByRole("button", { name: "Scan or take a photo" }).click();
    const view = scanner.getByRole("dialog", { name: "Scan or take a photo" });

    await expect(view).toBeVisible();
    if (another) await view.getByRole("switch", { name: "Add multiple" }).press("Space");

    return scanner.getByRole("dialog");
  }

  test("one pack opens its step filled in, and the reader is fetched only as the scanner opens", async ({
    playwright,
  }) => {
    await withCamera(
      playwright,
      [
        { code: MILK, seconds: 2 },
        { code: null, seconds: 1 },
      ],
      async (scanner) => {
        const wasm: string[] = [];
        const readerScripts: string[] = [];

        scanner.on("request", (request) => {
          if (new URL(request.url()).pathname.endsWith(".wasm")) wasm.push(request.url());
        });
        scanner.on("response", async (response) => {
          if (response.request().resourceType() !== "script") return;
          if ((await response.text().catch(() => "")).includes("zxing_reader")) {
            readerScripts.push(response.url());
          }
        });

        const panel = await openAddToPantry(scanner);

        await expect(panel.getByRole("button", { name: "Scan or take a photo" })).toBeEnabled();
        expect(wasm).toEqual([]);
        expect(readerScripts).toEqual([]);

        await panel.getByRole("button", { name: "Scan or take a photo" }).click();
        await expect(scanner.getByTestId("pantry-off-credit")).toContainText(
          "Product data from Open Food Facts"
        );

        const step = scanner.getByRole("dialog", { name: "milk" });

        await expect(step.getByText(/^Scanned · pack of 1 ?l$/)).toBeVisible();
        await expect(step.getByLabel("Amount")).toHaveValue("1");
        // The wasm came from this instance, after the scanner opened, as did the reader's script.
        expect(wasm).toHaveLength(1);
        expect(wasm[0]!.startsWith(`${stack.baseURL}/_next/`)).toBe(true);
        expect(readerScripts.length).toBeGreaterThan(0);
        // The camera stopped with the scan.
        await expect(scanner.locator("video")).toHaveCount(0);

        await step.getByRole("button", { name: "Done" }).click();
        const list = scanner.getByRole("dialog", { name: "Add to pantry" });

        await expect(toAdd(list, "milk")).toContainText(/1 ?l/);
        await list.getByTestId("add-pantry-ingredient").click();
        await expect(scanner.getByRole("dialog")).toHaveCount(0);
      }
    );
    await expect.poll(milkKept).toBe(1);
  });

  /** Whether the scanner's frame is closed around the code its camera shows. */
  async function frameOverCode(scanner: Page): Promise<boolean> {
    const frame = scanner.getByTestId("pantry-scan-frame");
    const video = scanner.locator("video");

    if ((await frame.getAttribute("data-on-code")) === null) return false;
    const [around, view, size] = await Promise.all([
      frame.boundingBox(),
      video.boundingBox(),
      video.evaluate((element: HTMLVideoElement) => ({
        width: element.videoWidth,
        height: element.videoHeight,
      })),
    ]);

    if (!around || !view) return false;
    const code = coverToView(
      {
        x: CODE_SHARE.x * size.width,
        y: CODE_SHARE.y * size.height,
        width: CODE_SHARE.width * size.width,
        height: CODE_SHARE.height * size.height,
      },
      size,
      view
    );

    return (
      around.x <= view.x + code.x &&
      around.y <= view.y + code.y &&
      around.x + around.width >= view.x + code.x + code.width &&
      around.y + around.height >= view.y + code.y + code.height &&
      around.width <= code.width + 40
    );
  }

  for (const phone of [false, true]) {
    test(`the frame closes around the code it reads and goes back once it has gone${phone ? ", on a light phone" : ""}`, async ({
      playwright,
    }) => {
      await withCamera(
        playwright,
        [
          { code: null, seconds: 1 },
          { code: MILK, seconds: 3 },
          { code: null, seconds: 8 },
        ],
        async (scanner) => {
          await openScanner(scanner, true, phone);
          const frame = scanner.getByTestId("pantry-scan-frame");

          await expect.poll(() => frameOverCode(scanner), { intervals: [100] }).toBe(true);
          await expect(frame).not.toHaveAttribute("data-on-code", { timeout: 10_000 });
        },
        phone
      );
    });
  }

  test("with Add multiple on, the same pack seen twice is one row of two packs", async ({
    playwright,
  }) => {
    await withCamera(
      playwright,
      [
        { code: null, seconds: 1 },
        { code: MILK, seconds: 1 },
        { code: null, seconds: 1.5 },
        { code: MILK, seconds: 1 },
        { code: null, seconds: 8 },
      ],
      async (scanner) => {
        const before = await milkKept();
        const view = await openScanner(scanner, true);

        await expect(toAdd(view, "milk")).toContainText(/2 × 1 ?l/);
        await expect(view.getByTestId("pantry-scanned-packs")).toHaveText("2 packs");
        // Save adds every row and closes the panel.
        await view.getByTestId("add-pantry-ingredient").click();
        await expect(scanner.getByRole("dialog")).toHaveCount(0);
        await expect.poll(milkKept).toBe(before + 2);
      }
    );
  });

  test("a code nothing knows asks for its food, and saving teaches the household", async ({
    playwright,
  }) => {
    await withCamera(
      playwright,
      [
        { code: UNKNOWN, seconds: 2 },
        { code: null, seconds: 1 },
      ],
      async (scanner) => {
        await openScanner(scanner, false);

        const step = scanner.getByRole("dialog", { name: "Which food is this?" });

        await expect(
          step.getByText("Barcode 5 410188 031300. Saving teaches your household this code.")
        ).toBeVisible();
        await expect(step.getByRole("button", { name: "Done" })).toBeDisabled();
        await step.getByTestId("pantry-scan-food").fill("quark");
        await step.getByRole("button", { name: "Done" }).click();

        const list = scanner.getByRole("dialog", { name: "Add to pantry" });

        await expect(toAdd(list, "quark")).toBeVisible();
        await list.getByTestId("add-pantry-ingredient").click();
        await expect(scanner.getByRole("dialog")).toHaveCount(0);
      }
    );
    await expect.poll(() => readPantryNames(stack)).toContain("quark");
    await expect
      .poll(() =>
        queryTrpc<{ food: { name: string } | null } | null>(
          stack.baseURL,
          stack.ownerCookies,
          "pantry.readBarcode",
          { code: UNKNOWN }
        )
      )
      .toMatchObject({ food: { name: "quark" } });
  });

  test("Change re-teaches a code its household knew as another food", async ({ playwright }) => {
    const taught = () =>
      queryTrpc<{ food: { name: string } | null } | null>(
        stack.baseURL,
        stack.ownerCookies,
        "pantry.readBarcode",
        { code: RELABELLED }
      );

    await withCamera(
      playwright,
      [
        { code: null, seconds: 1 },
        { code: RELABELLED, seconds: 2 },
        { code: null, seconds: 1 },
      ],
      async (scanner) => {
        // A first scan, saved as the answer has it, teaches the household butter.
        await openScanner(scanner, false);
        const step = scanner.getByRole("dialog", { name: /^butter$/i });

        await expect(step.getByText("Saving teaches your household this code.")).toHaveCount(0);
        await step.getByRole("button", { name: "Done" }).click();
        await scanner.getByTestId("add-pantry-ingredient").click();
        await expect(scanner.getByRole("dialog")).toHaveCount(0);
        await expect
          .poll(taught)
          .toMatchObject({ food: { name: expect.stringMatching(/^butter$/i) } });

        // Scanned again, onto the list: its row's Change makes it skyr, and keeps its code.
        const view = await openScanner(scanner, true);

        await view.locator("[data-pantry-to-add]").first().getByRole("button").first().click();
        await scanner
          .getByRole("dialog", { name: /^butter$/i })
          .getByRole("button", { name: "Change" })
          .click();
        const row = scanner.getByRole("dialog", { name: "Which food is this?" });

        await expect(
          row.getByText("Barcode 4 006381 333931. Saving teaches your household this code.")
        ).toBeVisible();
        await expect(row.getByRole("button", { name: "Done" })).toBeDisabled();
        await row.getByTestId("pantry-scan-food").fill("skyr");
        await row.getByRole("button", { name: "Done" }).click();
        await expect(toAdd(view, "skyr")).toBeVisible();
        await view.getByTestId("add-pantry-ingredient").click();
        await expect(scanner.getByRole("dialog")).toHaveCount(0);
      }
    );
    await expect.poll(taught).toMatchObject({ food: { name: "skyr" } });
  });

  test("offline the scan button is greyed and says why", async ({ playwright }) => {
    await withCamera(playwright, [{ code: null, seconds: 1 }], async (scanner) => {
      await expect(scanner.locator('[data-pantry-ingredient="milk"]')).toBeVisible();
      await goOffline(scanner);

      const panel = await openAddToPantry(scanner);

      await expect(panel.getByRole("button", { name: "Scan or take a photo" })).toBeDisabled();
      await expect(panel.getByText("Scanning and photos need a connection")).toBeVisible();
      await scanner.context().setOffline(false);
      await expect(panel.getByRole("button", { name: "Scan or take a photo" })).toBeEnabled();
      await expect(panel.getByText("Scanning and photos need a connection")).toHaveCount(0);
    });
  });

  test("plain HTTP away from this machine has no scanner, only photos to pick", async ({
    playwright,
  }) => {
    const { port } = new URL(stack.baseURL);
    const browser = await cameraBrowser(
      playwright.chromium,
      barcodeRecording([{ code: null, seconds: 1 }]),
      ["--host-resolver-rules=MAP pantry.norish.test 127.0.0.1"]
    );

    try {
      const origin = `http://pantry.norish.test:${port}`;
      const context = await browser.newContext({
        baseURL: origin,
        storageState: {
          cookies: stack.ownerCookies.map((cookie) => ({
            ...cookie,
            domain: "pantry.norish.test",
          })),
          origins: [],
        },
      });
      const away = await context.newPage();

      await away.goto("/groceries/pantry");
      expect(await away.evaluate(() => window.isSecureContext)).toBe(false);
      const panel = await openAddToPantry(away);

      await expect(panel.getByTestId("pantry-name")).toBeVisible();
      await expect(panel.getByRole("button", { name: "Scan or take a photo" })).toHaveCount(0);
      stack.ai.control.enqueue({
        kind: "success",
        content: JSON.stringify({ items: [{ name: "tomatoes", amount: "3", box: null }] }),
      });
      const chooser = away.waitForEvent("filechooser");

      await panel.getByRole("button", { name: "Pick or take a photo" }).click();
      await (await chooser).setFiles(PHOTO);
      await expect(toAdd(away.getByRole("dialog"), "tomatoes")).toContainText("3");
    } finally {
      await browser.close();
    }
  });
});
