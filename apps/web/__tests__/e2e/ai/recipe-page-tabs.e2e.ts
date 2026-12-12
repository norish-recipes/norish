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
let linkedId: string;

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
  linkedId = await callTrpc<string>(stack.baseURL, stack.ownerCookies, "recipes.create", linked);
  await waitForRecipe(
    stack.baseURL,
    stack.ownerCookies,
    linkedId,
    (stored) => stored.recipeIngredients.length === LINKED.length
  );
});

test("a phone switches tabs, and keeps the switch in view", async ({ page }) => {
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

  await expect.poll(switchTop).toBeGreaterThanOrEqual(0);
  expect(await switchTop()).toBeLessThan(60);
  await tab(page, "Info").click();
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
  await page.setViewportSize(PHONE);
  await page.goto(`/recipes/${linkedId}`);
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

type Point = { x: number; y: number };

/** A finger from `from` to `to` through the browser's own gesture handling. `slow` lets go at rest,
 * and `midway` looks while the finger is still down. */
async function swipe(
  page: Page,
  from: Point,
  to: Point,
  { slow = false, midway }: { slow?: boolean; midway?: () => Promise<void> } = {}
) {
  const cdp = await page.context().newCDPSession(page);
  const touch = (type: "touchStart" | "touchMove" | "touchEnd", point?: Point) =>
    cdp.send("Input.dispatchTouchEvent", { type, touchPoints: point ? [point] : [] });

  await touch("touchStart", from);
  for (let step = 1; step <= 10; step++) {
    await touch("touchMove", {
      x: from.x + ((to.x - from.x) * step) / 10,
      y: from.y + ((to.y - from.y) * step) / 10,
    });
    await page.waitForTimeout(slow ? 40 : 10);
  }
  await midway?.();
  if (slow) {
    await page.waitForTimeout(150);
    await touch("touchMove", to);
  }
  await touch("touchEnd");
  await cdp.detach();
}

// By slot: the neighbour beside the selected panel is inert, so no role finds it.
const panel = (page: Page) => page.locator('[data-slot="tabs-panel"]').filter({ visible: true });
const selected = (page: Page, name: string) =>
  expect(tab(page, name)).toHaveAttribute("aria-selected", "true");
/** The panels have come to rest: one of them, where it belongs. */
async function settled(page: Page) {
  await expect(panel(page)).toHaveCount(1);
  await expect
    .poll(() => panel(page).evaluate((node) => getComputedStyle(node.parentElement!).transform))
    .toBe("none");
}
const sideways = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
// Two ends of a swipe: from the right side to the left one is the next tab.
const RIGHT_SIDE = { x: 320, y: 600 };
const LEFT_SIDE = { x: 60, y: 600 };

test.describe("by touch", () => {
  test.use({ viewport: PHONE, hasTouch: true });

  test.beforeEach(async ({ page }) => {
    await page.goto(`/recipes/${recipeId}`);
    await selected(page, "Ingredients");
    await expect(cardOf(page, "ingredients-card")).toBeVisible();
  });

  test("a swipe goes to the neighbouring tab, and a short slow drag springs back", async ({
    page,
  }) => {
    await swipe(page, RIGHT_SIDE, LEFT_SIDE, {
      midway: async () => {
        // The neighbour is beside it, and nothing makes the page scroll sideways.
        await expect(panel(page)).toHaveCount(2);
        expect(await sideways(page)).toBeLessThanOrEqual(0);
      },
    });
    await selected(page, "Steps");
    await settled(page);
    await swipe(page, LEFT_SIDE, RIGHT_SIDE);
    await selected(page, "Ingredients");
    await settled(page);

    await swipe(page, RIGHT_SIDE, { x: 250, y: 600 }, { slow: true });
    await settled(page);
    await selected(page, "Ingredients");
    // Nothing before the first tab.
    await swipe(page, LEFT_SIDE, RIGHT_SIDE);
    await settled(page);
    await selected(page, "Ingredients");
  });

  test("right to left mirrors the swipe", async ({ page }) => {
    await page.evaluate(() => (document.documentElement.dir = "rtl"));
    await swipe(page, LEFT_SIDE, RIGHT_SIDE);
    await selected(page, "Steps");
    await settled(page);
    await swipe(page, RIGHT_SIDE, LEFT_SIDE);
    await selected(page, "Ingredients");
  });

  test("with reduced motion a swipe switches without sliding", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await swipe(page, RIGHT_SIDE, LEFT_SIDE, {
      midway: () => expect(panel(page)).toHaveCount(1),
    });
    await selected(page, "Steps");
  });

  test("a vertical scroll never switches", async ({ page }) => {
    await swipe(page, { x: 250, y: 700 }, { x: 170, y: 300 });
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(100);
    await settled(page);
    await selected(page, "Ingredients");
  });

  test("a drag that starts on an ingredient row doesn't tick it", async ({ page }) => {
    // Nor does it press a button it started on.
    const card = cardOf(page, "ingredients-card");
    // The units' plural forms arrive after the first draw.
    await expect(card).toContainText("grams");
    const amounts = (await card.textContent())!;
    const more = page.getByRole("button", { name: "More servings" }).filter({ visible: true });
    const button = (await more.boundingBox())!;
    const onButton = { x: button.x + 2, y: button.y + button.height / 2 };

    await swipe(page, onButton, { x: onButton.x + 25, y: onButton.y }, { slow: true });
    await settled(page);
    await expect(card).toHaveText(amounts);

    const row = page.getByText("Spice 3", { exact: true }).filter({ visible: true });
    await row.scrollIntoViewIfNeeded();
    const box = (await row.boundingBox())!;
    const from = { x: box.x + 10, y: box.y + box.height / 2 };
    const checkbox = page
      .getByRole("checkbox", { name: "Spice 3", exact: true })
      .filter({ visible: true });

    // A drag that stays on the row, then one that switches.
    await swipe(page, from, { x: from.x + 40, y: from.y }, { slow: true });
    await settled(page);
    await expect(checkbox).not.toBeChecked();
    await swipe(page, { x: 300, y: from.y }, { x: 80, y: from.y });
    await selected(page, "Steps");
    await settled(page);
    await swipe(page, LEFT_SIDE, RIGHT_SIDE);
    await selected(page, "Ingredients");
    await expect(checkbox).not.toBeChecked();
  });

  test("a swipe that starts on a step's ingredient line switches without opening it", async ({
    page,
  }) => {
    await page.goto(`/recipes/${linkedId}`);
    await tab(page, "Steps").click();

    const names = page.locator('[data-slot="step-ingredient-names"]').filter({ visible: true });
    const box = (await names.boundingBox())!;
    const y = box.y + box.height / 2;

    await swipe(page, { x: box.x + 10, y }, { x: box.x + 220, y });
    await selected(page, "Ingredients");
    await settled(page);
    await tab(page, "Steps").click();
    const line = page.locator('[data-slot="step-ingredients"]').filter({ visible: true });

    await expect(line.getByRole("listitem")).toHaveCount(0);
  });

  test("switching while the switch is stuck starts the new tab right under it", async ({
    page,
  }) => {
    const list = page.getByRole("tablist");
    const gap = async () => {
      const [above, below] = [(await list.boundingBox())!, (await panel(page).boundingBox())!];

      return Math.round(below.y - (above.y + above.height));
    };
    const atRest = await gap();
    const stuckTop = async () => (await list.boundingBox())!.y;
    const toBottom = () => page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));

    for (const name of ["Steps", "Info"]) {
      await toBottom();
      await expect.poll(stuckTop).toBeLessThan(60);
      // Info is far shorter than the steps.
      await swipe(page, RIGHT_SIDE, LEFT_SIDE);
      await selected(page, name);
      await settled(page);
      expect(await stuckTop()).toBeGreaterThanOrEqual(0);
      expect(await stuckTop()).toBeLessThan(60);
      expect(await gap()).toBe(atRest);
    }

    await tab(page, "Steps").click();
    await toBottom();
    await tab(page, "Ingredients").click();
    await expect.poll(stuckTop).toBeLessThan(60);
    expect(await gap()).toBe(atRest);
  });
});

test("a mouse drag doesn't swipe, and still selects text", async ({ page }) => {
  await page.setViewportSize(PHONE);
  await page.goto(`/recipes/${recipeId}`);
  await tab(page, "Info").click();

  const text = page.getByText("Better the next day.").filter({ visible: true });
  const box = (await text.boundingBox())!;

  await page.mouse.move(box.x + 120, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + 2, box.y + box.height / 2, { steps: 10 });
  await page.mouse.up();

  await selected(page, "Info");
  expect(await page.evaluate(() => String(window.getSelection()))).not.toBe("");
});

test("a shared link and a touch tablet's right column swipe too", async ({ browser }) => {
  const { url } = await callTrpc<{ url: string }>(
    stack.baseURL,
    stack.ownerCookies,
    "shareLinks.create",
    { target: { kind: "recipe", id: recipeId } }
  );
  const context = await browser.newContext({
    baseURL: stack.baseURL,
    viewport: PHONE,
    hasTouch: true,
  });
  const page = await context.newPage();

  try {
    await page.goto(url);
    await expect(cardOf(page, "ingredients-card")).toBeVisible();
    await swipe(page, RIGHT_SIDE, LEFT_SIDE);
    await selected(page, "Steps");

    await page.setViewportSize({ width: 1024, height: 768 });
    await page.goto(url);
    await expect(cardOf(page, "steps-card")).toBeVisible();
    const box = (await panel(page).boundingBox())!;
    const y = box.y + 40;

    await swipe(page, { x: box.x + box.width - 30, y }, { x: box.x + 30, y });
    await selected(page, "Info");
  } finally {
    await context.close();
  }
});
