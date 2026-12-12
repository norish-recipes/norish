// The recipe page's tabs on a phone, the desktop's sticky ingredients beside the steps, and a
// Share Link's page taking the same layout.
import type { Locator, Page } from "@playwright/test";

import type { AIE2EStack } from "./fixture";
import { waitForRecipe } from "../harness/recipes";
import { callTrpc } from "../harness/trpc";
import { expect, test } from "./fixture";

test.describe.configure({ mode: "serial" });

const PHONE = { width: 390, height: 844 };

const recipe = (name: string, steps: number) => ({
  name,
  url: `https://example.com/${encodeURIComponent(name)}`,
  notes: "Better the next day.",
  servings: 4,
  calories: 640,
  fat: "20",
  carbs: "70",
  protein: "30",
  systemUsed: "metric",
  recipeIngredients: Array.from({ length: 14 }, (_, order) => ({
    ingredientName: `Spice ${order + 1}`,
    ingredientId: null,
    amount: order + 1,
    unit: "g",
    order,
  })),
  steps: Array.from({ length: steps }, (_, order) => ({
    step: `Stir the pot slowly and taste it again, round ${order + 1}. `.repeat(3),
    order,
    systemUsed: "metric",
  })),
  tags: [],
  cuisines: [],
  categories: [],
  images: [],
  videos: [],
});

const LINKED = [
  "boneless chicken thighs",
  "toasted sesame oil",
  "less sodium soy sauce",
  "rice wine vinegar",
  "spring onions",
  "fresh ginger root",
  "garlic cloves",
  "cooked jasmine rice",
];

/** One step linked to more lines than its closed line can name. */
const linked = {
  ...recipe("Linked Stew", 1),
  recipeIngredients: LINKED.map((ingredientName, order) => ({
    ingredientName,
    ingredientId: null,
    amount: 1,
    unit: "tbsp",
    order,
  })),
  steps: [
    {
      step: "Combine everything.",
      order: 0,
      systemUsed: "metric",
      stepIngredients: LINKED.map((_, order) => ({ ingredientOrder: order, share: 1, order })),
    },
  ],
};

let stack: AIE2EStack;
let recipeId: string;
let stepless: string;

async function seed(name: string, steps: number): Promise<string> {
  const id = await callTrpc<string>(
    stack.baseURL,
    stack.ownerCookies,
    "recipes.create",
    recipe(name, steps)
  );

  await waitForRecipe(
    stack.baseURL,
    stack.ownerCookies,
    id,
    (stored) => stored.recipeIngredients.length === 14
  );

  return id;
}

const tab = (page: Page, name: string) => page.getByRole("tab", { name, exact: true });
const heading = (page: Page, name: string) => page.getByRole("heading", { name, exact: true });
const cardOf = (page: Page, testId: string) => page.getByTestId(testId).filter({ visible: true });
const ratingOf = (page: Page) => page.getByRole("group", { name: "Rating", exact: true });

test.beforeAll(async ({ aiStack }) => {
  stack = aiStack;
  recipeId = await seed("Tabbed Stew", 12);
  stepless = await seed("Stepless Stew", 0);
});

test("a phone switches tabs, and returns to a switch it had scrolled past", async ({ page }) => {
  await page.setViewportSize(PHONE);
  await page.goto(`/recipes/${recipeId}`);

  await expect(tab(page, "Ingredients")).toHaveAttribute("aria-selected", "true");
  await expect(cardOf(page, "ingredients-card")).toBeVisible();
  await expect(cardOf(page, "steps-card")).toHaveCount(0);

  // A ticked row outlives a switch.
  const row = page.getByText("Spice 1", { exact: true }).filter({ visible: true });

  await row.click();
  await tab(page, "Steps").click();
  await expect(cardOf(page, "steps-card")).toBeVisible();
  await expect(cardOf(page, "ingredients-card")).toHaveCount(0);

  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  const switchTop = () => tab(page, "Info").evaluate((node) => node.getBoundingClientRect().top);

  expect(await switchTop()).toBeLessThan(0);
  // A click would scroll the tab into view first, which is what is under test.
  await tab(page, "Info").dispatchEvent("click");
  await expect.poll(switchTop).toBeGreaterThanOrEqual(0);
  await expect.poll(switchTop).toBeLessThan(60);

  for (const name of ["Notes", "Nutrition"]) {
    await expect(heading(page, name)).toBeVisible();
  }
  await expect(page.getByTestId("credits-card").filter({ visible: true })).toBeVisible();

  await tab(page, "Ingredients").click();
  await expect(
    page.getByRole("checkbox", { name: "Spice 1", exact: true }).filter({ visible: true })
  ).toBeChecked();
});

test("a recipe without steps has no Steps tab", async ({ page }) => {
  await page.setViewportSize(PHONE);
  await page.goto(`/recipes/${stepless}`);

  await expect(tab(page, "Ingredients")).toBeVisible();
  await expect(tab(page, "Info")).toBeVisible();
  await expect(tab(page, "Steps")).toHaveCount(0);
});

test("on a desktop the ingredients stay in view while the steps scroll", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`/recipes/${recipeId}`);

  const card = page.getByTestId("ingredients-card").filter({ visible: true });
  const add = card.getByRole("button", { name: "Add to groceries" });

  await expect(tab(page, "Steps")).toHaveAttribute("aria-selected", "true");
  await expect(tab(page, "Ingredients")).toHaveCount(0);
  await expect(card).toBeVisible();

  await page.getByText("round 6.").filter({ visible: true }).first().scrollIntoViewIfNeeded();
  await page.mouse.wheel(0, 300);

  await expect.poll(async () => Math.round((await card.boundingBox())!.y)).toBe(96);
  await expect(add).toBeInViewport();

  // Too tall for a short window: the rows scroll, the controls and the button stay.
  await page.setViewportSize({ width: 1440, height: 600 });
  await expect(add).toBeInViewport();
  await expect(card.getByRole("button", { name: "More servings" })).toBeInViewport();
  const rows = card.locator('[data-slot="ingredients-rows"]');

  expect(await rows.evaluate((node) => node.scrollHeight > node.clientHeight)).toBe(true);
});

/** Two of the card's controls on one line, `start` before `end`, nothing wider than the window. */
async function expectControlsRow(page: Page, start: Locator, end: Locator) {
  const boxOf = async (locator: Locator) =>
    (await locator.filter({ visible: true }).boundingBox())!;
  const [first, last] = [await boxOf(start), await boxOf(end)];

  expect(Math.abs(first.y + first.height / 2 - (last.y + last.height / 2))).toBeLessThan(4);
  expect(first.x + first.width).toBeLessThanOrEqual(last.x);
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
  ).toBeLessThanOrEqual(0);
}

const stepperOf = (page: Page) => page.getByRole("button", { name: "More servings" });

test("the desktop's ingredient controls follow the column's width", async ({ page }) => {
  const options = page.getByRole("button", { name: "Ingredient options" });
  const metric = page.getByRole("button", { name: "Metric", exact: true });

  // A narrow column draws the phone's controls, a wide one all of them with the stepper last.
  for (const [width, start, end, left] of [
    [768, stepperOf(page), options, metric],
    [1440, metric, stepperOf(page), options],
  ] as const) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(`/recipes/${recipeId}`);

    await expect(start.filter({ visible: true })).toBeVisible();
    await expect(left.filter({ visible: true })).toHaveCount(0);
    await expectControlsRow(page, start, end);
  }
});

test("a shared link takes the tabs, without a rating or cookbooks", async ({ browser }) => {
  const { url } = await callTrpc<{ url: string }>(
    stack.baseURL,
    stack.ownerCookies,
    "shareLinks.create",
    { target: { kind: "recipe", id: recipeId } }
  );
  const context = await browser.newContext({ baseURL: stack.baseURL, viewport: PHONE });
  const page = await context.newPage();

  try {
    await page.goto(url);

    await expect(tab(page, "Ingredients")).toHaveAttribute("aria-selected", "true");
    // The app's phone controls, however wide the phone: a large one, or one on its side.
    for (const width of [440, 740]) {
      await page.setViewportSize({ width, height: 900 });
      await expect(
        page.getByRole("button", { name: "Ingredient options" }).filter({ visible: true })
      ).toBeVisible();
      await expect(
        page.getByRole("button", { name: "Metric", exact: true }).filter({ visible: true })
      ).toHaveCount(0);
    }
    await page.setViewportSize(PHONE);
    await tab(page, "Steps").click();
    await expect(cardOf(page, "steps-card")).toBeVisible();
    await tab(page, "Info").click();
    await expect(heading(page, "Notes")).toBeVisible();
    await expect(ratingOf(page)).toHaveCount(0);
    await expect(page.getByTestId("cookbooks-row")).toHaveCount(0);
    await expect(page.getByTestId("origin-card")).toHaveCount(0);
    // The source stays; who added the recipe and when doesn't.
    await expect(page.getByRole("link", { name: /example\.com/ })).toBeVisible();
    await expect(page.getByText(/^Added by/)).toHaveCount(0);

    await page.setViewportSize({ width: 1440, height: 900 });
    await expect(tab(page, "Steps").filter({ visible: true })).toBeVisible();
    await expect(page.getByTestId("ingredients-card").filter({ visible: true })).toBeVisible();
    await page.setViewportSize({ width: 768, height: 1024 });
    const options = page.getByRole("button", { name: "Ingredient options" });

    await expect(options).toBeVisible();
    await expectControlsRow(page, stepperOf(page), options);
  } finally {
    await context.close();
  }
});

test("the rating under the notes rates, and nothing of it stays in the header", async ({
  page,
}) => {
  await page.setViewportSize(PHONE);
  await page.goto(`/recipes/${recipeId}`);
  await expect(page.locator("header").getByRole("button", { name: /^Rate / })).toHaveCount(0);
  await tab(page, "Info").click();

  const rating = ratingOf(page).filter({ visible: true });
  const star = rating.getByRole("button", { name: "Rate 4 out of 5" });
  const summary = rating.locator('[data-slot="rating-summary"]');

  await expect(summary).toHaveCount(0);
  await star.click();
  await expect(star).toHaveAttribute("aria-pressed", "true");
  await expect(summary).toHaveText("4 · 1 rating");

  await page.reload();
  await tab(page, "Info").click();
  await expect(summary).toHaveText("4 · 1 rating");
});

test("a tapped step is struck through and greyed until it is tapped again", async ({ page }) => {
  await page.setViewportSize(PHONE);
  await page.goto(`/recipes/${recipeId}`);
  await tab(page, "Steps").click();

  const number = page.locator('[data-slot="step-number"]').filter({ visible: true }).first();
  const text = number.locator("..");
  const color = await text.evaluate((node) => getComputedStyle(node).color);

  await expect(text).toHaveCSS("text-decoration-line", "none");
  await number.click();
  await expect(text).toHaveCSS("text-decoration-line", "line-through");
  await expect(text).not.toHaveCSS("color", color);
  await number.click();
  await expect(text).toHaveCSS("text-decoration-line", "none");
  await expect(text).toHaveCSS("color", color);
});

test("a step's line names what fits whole, and follows a resize", async ({ page }) => {
  const id = await callTrpc<string>(stack.baseURL, stack.ownerCookies, "recipes.create", linked);

  await waitForRecipe(
    stack.baseURL,
    stack.ownerCookies,
    id,
    (stored) => stored.recipeIngredients.length === LINKED.length
  );
  await page.setViewportSize(PHONE);
  await page.goto(`/recipes/${id}`);
  await tab(page, "Steps").click();

  const line = page.locator('[data-slot="step-ingredients"]').filter({ visible: true });
  const names = line.locator('[data-slot="step-ingredient-names"]');
  const more = line.locator('[data-slot="step-ingredients-more"]');
  const hidden = () => more.textContent().then((text) => Number(text?.slice(1)));
  const truncated = () => names.evaluate((node) => node.scrollWidth > node.clientWidth);

  await expect(more).toBeVisible();
  expect(await truncated()).toBe(false);
  // Opening keeps the line as it is and unfolds every ingredient beneath it, with no ticks.
  const toggle = line.getByRole("button");
  const closed = await toggle.textContent();

  await toggle.click();
  await expect(line.getByRole("listitem")).toHaveCount(LINKED.length);
  await expect(line.getByRole("checkbox")).toHaveCount(0);
  expect(await toggle.textContent()).toBe(closed);
  await toggle.click();

  const onPhone = await hidden();

  await page.setViewportSize({ width: 740, height: 844 });
  await expect.poll(hidden).toBeLessThan(onPhone);
  expect(await truncated()).toBe(false);
});
