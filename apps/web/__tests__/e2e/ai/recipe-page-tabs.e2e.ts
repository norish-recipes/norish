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
  await expect(heading(page, "Ingredients")).toBeVisible();
  await expect(heading(page, "Steps")).toBeHidden();

  // A ticked row outlives a switch.
  const row = page.getByText("Spice 1", { exact: true }).filter({ visible: true });

  await row.click();
  await tab(page, "Steps").click();
  await expect(heading(page, "Steps")).toBeVisible();
  await expect(heading(page, "Ingredients")).toBeHidden();

  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  const switchTop = () => tab(page, "Info").evaluate((node) => node.getBoundingClientRect().top);

  expect(await switchTop()).toBeLessThan(0);
  // A click would scroll the tab into view first, which is what is under test.
  await tab(page, "Info").dispatchEvent("click");
  await expect.poll(switchTop).toBeGreaterThanOrEqual(0);
  await expect.poll(switchTop).toBeLessThan(60);

  for (const name of ["Notes", "Nutrition", "Source"]) {
    await expect(heading(page, name)).toBeVisible();
  }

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
  const add = card.getByRole("button", { name: "Add", exact: true });

  await expect(tab(page, "Steps")).toHaveAttribute("aria-selected", "true");
  await expect(tab(page, "Ingredients")).toHaveCount(0);
  await expect(card).toBeVisible();

  await page.getByText("round 6.").filter({ visible: true }).first().scrollIntoViewIfNeeded();
  await page.mouse.wheel(0, 300);

  await expect.poll(async () => Math.round((await card.boundingBox())!.y)).toBe(96);
  await expect(add).toBeInViewport();

  // Too tall for a short window: the rows scroll, the title and the button stay.
  await page.setViewportSize({ width: 1440, height: 600 });
  await expect(add).toBeInViewport();
  await expect(card.getByRole("heading", { name: "Ingredients" })).toBeInViewport();
  const rows = card.locator('[data-slot="ingredients-rows"]');

  expect(await rows.evaluate((node) => node.scrollHeight > node.clientHeight)).toBe(true);
});

/** The card's title and its servings stepper sit on one line, with nothing wider than the window. */
async function expectOneLineHeader(page: Page) {
  const card = page.getByTestId("ingredients-card").filter({ visible: true });
  const middle = async (locator: Locator) => {
    const box = (await locator.boundingBox())!;

    return box.y + box.height / 2;
  };
  const title = await middle(card.getByRole("heading", { name: "Ingredients" }));
  const stepper = await middle(card.getByRole("button", { name: "More servings" }));

  expect(Math.abs(title - stepper)).toBeLessThan(4);
  // On one line by fitting, not by cutting the title short.
  expect(
    await card
      .getByRole("heading", { name: "Ingredients" })
      .evaluate((node) => node.scrollWidth - node.clientWidth)
  ).toBeLessThanOrEqual(0);
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
  ).toBeLessThanOrEqual(0);
}

test("the desktop's ingredients title and controls stay on one line", async ({ page }) => {
  const options = page.getByRole("button", { name: "Ingredient options" });
  const metric = page.getByRole("button", { name: "Metric", exact: true });

  // A narrow column draws the phone's controls, a wide one all of them.
  for (const [width, shown, left] of [
    [768, options, metric],
    [1440, metric, options],
  ] as const) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(`/recipes/${recipeId}`);

    await expect(shown.filter({ visible: true })).toBeVisible();
    await expect(left.filter({ visible: true })).toHaveCount(0);
    await expectOneLineHeader(page);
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
    await expect(heading(page, "Steps")).toBeVisible();
    await tab(page, "Info").click();
    await expect(heading(page, "Notes")).toBeVisible();
    await expect(ratingOf(page)).toHaveCount(0);
    await expect(page.getByTestId("cookbooks-card")).toHaveCount(0);

    await page.setViewportSize({ width: 1440, height: 900 });
    await expect(tab(page, "Steps").filter({ visible: true })).toBeVisible();
    await expect(page.getByTestId("ingredients-card").filter({ visible: true })).toBeVisible();
    await page.setViewportSize({ width: 768, height: 1024 });
    await expect(page.getByRole("button", { name: "Ingredient options" })).toBeVisible();
    await expectOneLineHeader(page);
  } finally {
    await context.close();
  }
});

test("the rating card in Info rates, and nothing of it stays in the header", async ({ page }) => {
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
  const onPhone = await hidden();

  await page.setViewportSize({ width: 740, height: 844 });
  await expect.poll(hidden).toBeLessThan(onPhone);
  expect(await truncated()).toBe(false);
});

/** Amounts of one to four figures, units short, long and absent. */
const MIXED = [
  { amount: 1500, unit: "g", ingredientName: "plain flour" },
  { amount: 2, unit: null, ingredientName: "eggs" },
  { amount: 0.5, unit: "tsp", ingredientName: "fine salt" },
  { amount: 1, unit: "big heaped spoons from the old jar", ingredientName: "golden syrup" },
  { amount: null, unit: null, ingredientName: "black pepper" },
];

/** Where each row's amount ends and its unit and name start, as drawn, and how the units fit. */
function columnEdges(list: Locator) {
  return list.evaluate((ul) => {
    const drawn = (node: Node) => {
      const range = document.createRange();

      range.selectNodeContents(node);

      return Array.from(range.getClientRects());
    };
    const edges = (slot: string, edge: "left" | "right") =>
      Array.from(ul.querySelectorAll(`[data-slot="ingredient-${slot}"]`))
        .filter((cell) => cell.textContent)
        .map((cell) => Math[edge === "left" ? "min" : "max"](...drawn(cell).map((r) => r[edge])));
    const units = Array.from(ul.querySelectorAll<HTMLElement>('[data-slot="ingredient-unit"]'));
    const broken = units.flatMap((unit) => {
      const text = document.createTreeWalker(unit, NodeFilter.SHOW_TEXT).nextNode();

      return Array.from(text?.textContent?.matchAll(/\S+/g) ?? []).filter((word) => {
        const range = document.createRange();

        range.setStart(text!, word.index);
        range.setEnd(text!, word.index + word[0].length);

        return range.getClientRects().length > 1;
      });
    });

    return {
      amountEnds: edges("amount", "right"),
      unitStarts: edges("unit", "left"),
      nameStarts: edges("name", "left"),
      broken: broken.length,
      widestUnit: Math.max(...units.map((unit) => unit.getBoundingClientRect().width)),
      width: ul.getBoundingClientRect().width,
    };
  });
}

test("amounts, units and names line up in their columns", async ({ page }) => {
  const id = await callTrpc<string>(stack.baseURL, stack.ownerCookies, "recipes.create", {
    ...recipe("Mixed Loaf", 0),
    recipeIngredients: MIXED.map((line, order) => ({ ...line, ingredientId: null, order })),
  });

  await waitForRecipe(
    stack.baseURL,
    stack.ownerCookies,
    id,
    (stored) => stored.recipeIngredients.length === MIXED.length
  );
  // A rolling figure keeps a second copy of itself for screen readers; a still one is only text.
  await page.emulateMedia({ reducedMotion: "reduce" });

  for (const size of [{ width: 1440, height: 900 }, PHONE]) {
    await page.setViewportSize(size);
    await page.goto(`/recipes/${id}`);
    const list = page.getByTestId("ingredients-card").filter({ visible: true }).getByRole("list");

    await expect(list.getByRole("listitem")).toHaveCount(MIXED.length);
    const { amountEnds, unitStarts, nameStarts, broken, widestUnit, width } =
      await columnEdges(list);
    const spread = (edges: number[]) => Math.max(...edges) - Math.min(...edges);

    expect([amountEnds.length, unitStarts.length, nameStarts.length]).toEqual([4, 3, 5]);
    for (const edges of [amountEnds, unitStarts, nameStarts]) {
      expect(spread(edges)).toBeLessThanOrEqual(1);
    }
    // The long unit wraps between its words, inside the capped column.
    expect(widestUnit).toBeLessThanOrEqual(width * 0.35 + 1);
    expect(broken).toBe(0);
  }
});
