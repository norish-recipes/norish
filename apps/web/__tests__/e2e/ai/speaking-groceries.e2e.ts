/** Speaking in Add groceries: the Pantry's listening view over a list of names, amounts and Stores.
 * Only the transcription and the AI are the harness's fake provider. */
import { randomUUID } from "node:crypto";
import type { Browser, Locator, Page } from "@playwright/test";

import type { AIE2EStack } from "./fixture";
import { barcodeRecording, cameraBrowser } from "../harness/barcode-camera";
import { goOffline } from "../harness/go-offline";
import { openGroceries, rowFor } from "../harness/groceries";
import { deleteEveryGrocery } from "../harness/reset";
import { spokenRecording } from "../harness/spoken-recording";
import { callTrpc } from "../harness/trpc";
import { expect, test } from "./fixture";
import { createPlainStore, deleteStoresNamed } from "./grocery-aisles-support";
import { resetCatalogueScenario, seedCatalogue } from "./ingredient-catalogue-support";
import { readGroceries, seedStorePreference } from "./pantry-support";

test.describe.configure({ mode: "serial" });

const DAIRY = "Spoken dairy";
const BAKERY = "Spoken bakery";

let stack: AIE2EStack;
let browser: Browser;
let page: Page;
let dairy: string;
let bakery: string;

test.beforeAll(async ({ aiStack, playwright }) => {
  stack = aiStack;
  await callTrpc(stack.baseURL, stack.ownerCookies, "admin.updateTranscriptionConfig", {
    provider: "generic-openai",
    endpoint: stack.ai.url,
    model: "test-whisper",
  });
  const recording = spokenRecording([
    { speaks: false, seconds: 1 },
    { speaks: true, seconds: 1.2 },
    { speaks: false, seconds: 60 },
  ]);

  browser = await cameraBrowser(
    playwright.chromium,
    barcodeRecording([{ code: null, seconds: 1 }]),
    [`--use-file-for-fake-audio-capture=${recording}`]
  );
});

test.beforeEach(async () => {
  await resetCatalogueScenario();
  await seedCatalogue([{ name: "milk", aliases: [{ text: "milk", locale: "en" }] }]);
  dairy = await seedStorePreference(stack, DAIRY, "milk");
  bakery = (await createPlainStore(stack, BAKERY)).id;
  const context = await browser.newContext({
    baseURL: stack.baseURL,
    storageState: { cookies: stack.ownerCookies, origins: [] },
  });

  page = await context.newPage();
  await openGroceries(page);
});

test.afterEach(() => page.context().close());

test.afterAll(async () => {
  await browser?.close();
  await callTrpc(stack.baseURL, stack.ownerCookies, "admin.updateTranscriptionConfig", {
    provider: "disabled",
  });
});

const says = (content: string) => ({ kind: "success", content }) as const;
const names = (...foods: string[]) => says(JSON.stringify({ foods }));
const field = () => page.getByPlaceholder("e.g., 2 lbs chicken breast");
const row = (panel: Locator, name: string) => panel.locator(`[data-grocery-to-add="${name}"]`);
const storeOf = (panel: Locator, name: string) => row(panel, name).getByTestId("row-store");

async function openAdd(): Promise<Locator> {
  await page.getByRole("button", { name: "Add Item" }).click();
  await expect(field()).toBeFocused();

  return page.getByRole("dialog");
}

/** Add groceries with the microphone on. */
async function speak(): Promise<Locator> {
  const panel = await openAdd();

  await panel.getByRole("button", { name: "Speak" }).click();
  await expect(panel.getByRole("button", { name: "Stop listening" })).toBeVisible();

  return panel;
}

test("rows get the Store they went to before, one is changed, and Add adds them together", async ({
  ai,
}) => {
  ai.control.enqueueTranscript(says("Uh, two litres of milk until Friday, bread and six eggs"));
  ai.control.enqueue(names("milk", "bread", "eggs"));
  const panel = await speak();

  await expect(row(panel, "eggs")).toContainText("6");
  await expect(row(panel, "milk")).toContainText(/2 ?l/);
  // No date on the row, and the day it was said with is left over.
  await expect(row(panel, "milk")).not.toContainText(/Fri|date/i);
  const green = panel.getByTestId("heard-words").locator(".text-accent-text");

  await expect(green.filter({ hasText: "milk" })).toHaveCount(1);
  await expect(green.filter({ hasText: "Friday" })).toHaveCount(0);
  await expect(storeOf(panel, "milk")).toHaveText(DAIRY);
  await expect(storeOf(panel, "bread")).toContainText("Store");

  await storeOf(panel, "bread").click();
  await page.getByRole("option", { name: BAKERY }).click();
  await expect(storeOf(panel, "bread")).toHaveText(BAKERY);
  await expect(storeOf(panel, "eggs")).toContainText("Store");

  await panel.getByRole("button", { name: "Add", exact: true }).click();
  await expect(field()).toBeFocused();
  await expect(panel.locator("[data-grocery-to-add]")).toHaveCount(0);
  await expect
    .poll(() => readGroceries(stack))
    .toEqual([
      { name: "bread", storeId: bakery, isDone: false },
      { name: "eggs", storeId: null, isDone: false },
      { name: "milk", storeId: dairy, isDone: false },
    ]);
});

test("a row shows the Store the server gives it, and the rows of a picked one just deleted come back", async ({
  ai,
}) => {
  await seedCatalogue([{ name: "breadcrumbs", aliases: [{ text: "breadcrumbs", locale: "en" }] }]);
  bakery = await seedStorePreference(stack, BAKERY, "breadcrumbs");
  const milk = randomUUID();

  await callTrpc(stack.baseURL, stack.ownerCookies, "groceries.create", [
    { id: milk, name: "milk", unit: null, amount: 1, isDone: false },
  ]);
  await callTrpc(stack.baseURL, stack.ownerCookies, "groceries.assignToStore", {
    groceryId: milk,
    version: 1,
    storeId: null,
    savePreference: false,
  });
  expect(await readGroceries(stack)).toEqual([{ name: "milk", storeId: null, isDone: false }]);

  const said = async (sentence: string, ...foods: string[]) => {
    ai.control.enqueueTranscript(says(sentence));
    ai.control.enqueue(names(...foods));

    return speak();
  };
  const add = (panel: Locator) => panel.getByRole("button", { name: "Add", exact: true }).click();
  const storesOnTheList = async () =>
    (await readGroceries(stack)).map(({ name, storeId }) => [name, storeId]);
  let panel = await said("milk, panko breadcrumbs and soup", "milk", "panko breadcrumbs", "soup");

  // The open milk has no Store and keeps none, though milk went to the dairy before.
  await expect(storeOf(panel, "milk")).toContainText("No store");
  await expect(storeOf(panel, "panko breadcrumbs")).toHaveText(BAKERY);
  await storeOf(panel, "soup").click();
  await page.getByRole("option", { name: DAIRY }).click();
  await add(panel);
  await expect.poll(storesOnTheList).toEqual([
    ["milk", null],
    ["panko breadcrumbs", bakery],
    ["soup", dairy],
  ]);

  // The soup's Store was picked for one add only. The bread's is deleted as its add is on its way.
  await deleteEveryGrocery();
  await page.reload();
  panel = await said("soup, bread and rice", "soup", "bread", "rice");
  await expect(storeOf(panel, "soup")).toContainText("No store");
  await storeOf(panel, "bread").click();
  await page.getByRole("option", { name: BAKERY }).click();
  await page.route(
    "**/api/trpc/groceries.create*",
    async (route) => {
      await deleteStoresNamed(stack, BAKERY);
      await route.continue();
    },
    { times: 1 }
  );
  await add(panel);
  await expect(page.getByText("Operation failed")).toBeVisible();
  for (const name of ["soup", "bread", "rice"])
    await expect(storeOf(panel, name)).toContainText("No store");
  expect(await storesOnTheList()).toEqual([]);
  await add(panel);
  await expect.poll(storesOnTheList).toEqual([
    ["bread", null],
    ["rice", null],
    ["soup", null],
  ]);
});

test("the list stays when the view closes, to be corrected, cut and added with a typed one", async ({
  ai,
}) => {
  ai.control.enqueueTranscript(says("one litre of mint and some rice"));
  ai.control.enqueue(names("mint", "rice"));
  const panel = await speak();

  await expect(row(panel, "rice")).toBeVisible();
  await panel.getByRole("button", { name: "Back" }).click();
  await expect(page.getByTestId("listening-view")).toHaveCount(0);
  await expect(field()).toBeFocused();
  await expect(storeOf(panel, "mint")).toContainText("No store");

  await row(panel, "mint").getByRole("button", { name: /^Edit/ }).click();
  const text = panel.getByRole("textbox", { name: "Item" });

  await expect(text).toBeFocused();
  await text.fill("2 l milk");
  await text.press("Enter");
  await expect(storeOf(panel, "milk")).toHaveText(DAIRY);
  await row(panel, "rice").getByRole("button", { name: "Don't add rice" }).click();
  await expect(row(panel, "rice")).toHaveCount(0);

  await field().fill("butter");
  await field().press("Enter");
  await expect(rowFor(page, "milk")).toBeVisible();
  await expect
    .poll(async () => (await readGroceries(stack)).map(({ name }) => name))
    .toEqual(["butter", "milk"]);
});

test("offline the mic is greyed and says why, and what was heard is kept", async ({ ai }) => {
  ai.control.enqueueTranscript(says("two litres of milk"));
  ai.control.enqueue(names("milk"));
  const panel = await speak();

  await expect(row(panel, "milk")).toBeVisible();
  await panel.getByRole("button", { name: "Back" }).click();
  await goOffline(page);
  await expect(panel.getByRole("button", { name: "Speak" })).toBeDisabled();
  await expect(panel.getByText("Speaking needs a connection")).toBeVisible();
  await expect(storeOf(panel, "milk")).toHaveText(DAIRY);
  await page.context().setOffline(false);
  await expect(panel.getByRole("button", { name: "Speak" })).toBeEnabled();
  await panel.getByRole("button", { name: "Add", exact: true }).click();
  await expect(rowFor(page, "milk")).toBeVisible();
});

test("words without a grocery say so in this list's words", async ({ ai }) => {
  ai.control.enqueueTranscript(says("well, let me see"));
  ai.control.enqueue(names());
  const panel = await speak();

  await expect(panel.getByTestId("heard-words")).toHaveText(/^well, let me see\s*$/);
  await panel.getByRole("button", { name: "Stop listening" }).click();
  await expect(panel.getByTestId("listening-note")).toContainText("No groceries heard");
});

test("without transcription there is no mic", async () => {
  await callTrpc(stack.baseURL, stack.ownerCookies, "admin.updateTranscriptionConfig", {
    provider: "disabled",
  });
  await page.reload();
  const panel = await openAdd();

  await expect(panel.getByRole("button", { name: "Speak" })).toHaveCount(0);
});
