// The recipe page's tabs on a phone, the desktop's sticky ingredients beside the steps, and a
// Share Link's page taking the same layout.
import type { Browser, BrowserContextOptions, Locator, Page } from "@playwright/test";

import type { Point } from "../harness/pointer";
import type { AIE2EStack } from "./fixture";
import { waitForRecipe } from "../harness/recipes";
import { settled } from "../harness/settled";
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
const tickOf = (page: Page, name: string) =>
  page.getByRole("checkbox", { name, exact: true }).filter({ visible: true });

/** How far under the window's top a page goes back to the switch. */
const SWITCH_PLACE = { phone: 8, desktop: 96 };
const switchTop = async (page: Page) => (await page.getByRole("tablist").boundingBox())!.y;

/** The page is back at the switch; a scroll position is rounded, so a pixel either way. */
async function expectAtSwitch(page: Page) {
  const off = async () => Math.abs((await switchTop(page)) - SWITCH_PLACE.phone);

  await expect.poll(off).toBeLessThanOrEqual(1);
}

const expectSwitchGone = (page: Page) => expect(page.getByRole("tablist")).not.toBeInViewport();

const toBottom = (page: Page) =>
  page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));

async function expectNoSidewaysOverflow(page: Page) {
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
  ).toBeLessThanOrEqual(0);
}

/** A new Share Link for the recipe, with a visitor's own phone to open it on. */
async function shareLinkPage(browser: Browser, options: BrowserContextOptions = {}) {
  const { url } = await callTrpc<{ url: string }>(
    stack.baseURL,
    stack.ownerCookies,
    "shareLinks.create",
    { target: { kind: "recipe", id: recipeId } }
  );
  const context = await browser.newContext({ baseURL: stack.baseURL, viewport: PHONE, ...options });

  return { url, context, page: await context.newPage() };
}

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

test("a phone switches tabs, and the switch scrolls away with the page", async ({ page }) => {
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

  await toBottom(page);
  await expectSwitchGone(page);
  await page.evaluate(() => window.scrollTo(0, 0));
  await expect(page.getByRole("tablist")).toBeInViewport();
  await tab(page, "Info").click();

  for (const name of ["Notes", "Nutrition"]) {
    await expect(heading(page, name)).toBeVisible();
  }
  await expect(page.getByTestId("credits-card").filter({ visible: true })).toBeVisible();

  await tab(page, "Ingredients").click();
  await expect(tickOf(page, "Spice 1")).toBeChecked();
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
  await expectSwitchGone(page);
  await expect(add).toBeInViewport();

  // Too tall for a short window: the rows scroll, the controls and the button stay.
  await page.setViewportSize({ width: 1440, height: 600 });
  await expect(add).toBeInViewport();
  await expect(card.getByRole("button", { name: "More servings" })).toBeInViewport();
  const rows = card.locator('[data-slot="ingredients-rows"]');

  expect(await rows.evaluate((node) => node.scrollHeight > node.clientHeight)).toBe(true);

  // A filled button as wide as the rows.
  await expect(add).not.toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
  expect((await add.boundingBox())!.width).toBeCloseTo((await rows.boundingBox())!.width, 0);
  await add.click();
  await expect(page.getByRole("dialog", { name: "Add to Groceries" })).toBeVisible();
});

/** Two of the card's controls on one line, `start` before `end`, nothing wider than the window. */
async function expectControlsRow(page: Page, start: Locator, end: Locator) {
  const boxOf = async (locator: Locator) =>
    (await locator.filter({ visible: true }).boundingBox())!;
  const [first, last] = [await boxOf(start), await boxOf(end)];

  expect(Math.abs(first.y + first.height / 2 - (last.y + last.height / 2))).toBeLessThan(4);
  expect(first.x + first.width).toBeLessThanOrEqual(last.x);
  await expectNoSidewaysOverflow(page);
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
  const { url, context, page } = await shareLinkPage(browser);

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

type Finger = Point & { id: number };

/** Sends touches through the browser's own gesture handling. A `touchEnd` names the fingers that
 * lift, or none for all of them. */
async function touches(page: Page) {
  const cdp = await page.context().newCDPSession(page);
  const send = (type: "touchStart" | "touchMove" | "touchEnd", ...touchPoints: Finger[]) =>
    cdp.send("Input.dispatchTouchEvent", { type, touchPoints });

  return { send, release: () => cdp.detach() };
}

/** What gives a synthetic swipe its speed, and how long a finger rests before it lets go. */
const MOVES = 10;
const QUICK_MOVE_MS = 10;
const SLOW_MOVE_MS = 40;
const REST_MS = 150;

/** One finger from `from` to `to`. `slow` lets go at rest, and `midway` looks while the finger is
 * still down. */
async function swipe(
  page: Page,
  from: Point,
  to: Point,
  { slow = false, midway }: { slow?: boolean; midway?: () => Promise<void> } = {}
) {
  const { send, release } = await touches(page);

  await send("touchStart", { ...from, id: 1 });
  for (let move = 1; move <= MOVES; move++) {
    await send("touchMove", {
      x: from.x + ((to.x - from.x) * move) / MOVES,
      y: from.y + ((to.y - from.y) * move) / MOVES,
      id: 1,
    });
    await page.waitForTimeout(slow ? SLOW_MOVE_MS : QUICK_MOVE_MS);
  }
  await midway?.();
  if (slow) {
    await page.waitForTimeout(REST_MS);
    await send("touchMove", { ...to, id: 1 });
  }
  await send("touchEnd");
  await release();
}

/** A flick that is over before the page draws another frame. */
async function flick(page: Page, from: Point, to: Point) {
  const { send, release } = await touches(page);

  await Promise.all([
    send("touchStart", { ...from, id: 1 }),
    send("touchMove", { ...to, id: 1 }),
    send("touchEnd"),
  ]);
  await release();
}

/** Each tab with a card only it shows. */
const CARDS = { Ingredients: "ingredients-card", Steps: "steps-card", Info: "credits-card" };

type TabName = keyof typeof CARDS;
/** A phone's page gutter, where a panel at rest starts. */
const GUTTER = 16;

const panel = (page: Page, name: TabName) => page.getByRole("tabpanel", { name, exact: true });
const leftOf = async (locator: Locator) => Math.round((await locator.boundingBox())?.x ?? NaN);
const selected = (page: Page, name: TabName) =>
  expect(tab(page, name)).toHaveAttribute("aria-selected", "true");

/** The tab is picked, and its panel is the only one on screen, in its own place. */
async function settledOn(page: Page, name: TabName, left = GUTTER) {
  await selected(page, name);
  for (const [other, card] of Object.entries(CARDS)) {
    await expect(cardOf(page, card)).toHaveCount(other === name ? 1 : 0);
  }
  await expect.poll(() => leftOf(panel(page, name))).toBe(left);
}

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
        await expect(cardOf(page, "steps-card")).toBeInViewport();
        const ingredients = (await panel(page, "Ingredients").boundingBox())!;

        expect(ingredients.x).toBeLessThan(0);
        expect(await leftOf(cardOf(page, "steps-card"))).toBe(
          Math.round(ingredients.x + ingredients.width) + GUTTER
        );
        await expectNoSidewaysOverflow(page);
      },
    });
    await settledOn(page, "Steps");
    await swipe(page, LEFT_SIDE, RIGHT_SIDE);
    await settledOn(page, "Ingredients");

    await swipe(page, RIGHT_SIDE, { x: 250, y: 600 }, { slow: true });
    await settledOn(page, "Ingredients");
    // Nothing before the first tab.
    await swipe(page, LEFT_SIDE, RIGHT_SIDE);
    await settledOn(page, "Ingredients");
  });

  test("right to left mirrors the swipe", async ({ page }) => {
    await page.evaluate(() => (document.documentElement.dir = "rtl"));
    await swipe(page, LEFT_SIDE, RIGHT_SIDE);
    await settledOn(page, "Steps");
    await swipe(page, RIGHT_SIDE, LEFT_SIDE);
    await selected(page, "Ingredients");
  });

  test("with reduced motion a swipe switches without sliding", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await swipe(page, RIGHT_SIDE, LEFT_SIDE, {
      midway: () => settledOn(page, "Ingredients"),
    });
    await selected(page, "Steps");
  });

  test("a vertical scroll never switches", async ({ page }) => {
    await swipe(page, { x: 250, y: 700 }, { x: 170, y: 300 });
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(100);
    await settledOn(page, "Ingredients");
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
    await settledOn(page, "Ingredients");
    await expect(card).toHaveText(amounts);

    const row = page.getByText("Spice 3", { exact: true }).filter({ visible: true });

    await row.scrollIntoViewIfNeeded();
    const box = (await row.boundingBox())!;
    const from = { x: box.x + 10, y: box.y + box.height / 2 };
    const checkbox = tickOf(page, "Spice 3");

    // A drag that stays on the row, then one that switches.
    await swipe(page, from, { x: from.x + 40, y: from.y }, { slow: true });
    await settledOn(page, "Ingredients");
    await expect(checkbox).not.toBeChecked();
    await swipe(page, { x: 300, y: from.y }, { x: 80, y: from.y });
    await settledOn(page, "Steps");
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
    await settledOn(page, "Ingredients");
    await tab(page, "Steps").click();
    const line = page.locator('[data-slot="step-ingredients"]').filter({ visible: true });

    await expect(line.getByRole("listitem")).toHaveCount(0);
  });

  /** From the switch down to the start of the tab's panel. */
  const gap = async (page: Page, name: TabName) => {
    const above = (await page.getByRole("tablist").boundingBox())!;
    const below = (await panel(page, name).boundingBox())!;

    return Math.round(below.y - (above.y + above.height));
  };
  const pageHeight = (page: Page) => page.evaluate(() => document.documentElement.scrollHeight);

  test("a swipe from down a tab goes back to the switch, the new tab at its top", async ({
    page,
  }) => {
    const atRest = await gap(page, "Ingredients");
    const swipeTo = async (name: TabName, from: Point, to: Point) => {
      await toBottom(page);
      await expectSwitchGone(page);
      await swipe(page, from, to);
      await settledOn(page, name);
      await expectAtSwitch(page);
      expect(await gap(page, name)).toBe(atRest);
    };

    await swipeTo("Steps", RIGHT_SIDE, LEFT_SIDE);
    // Info is far shorter than the steps.
    await swipeTo("Info", RIGHT_SIDE, LEFT_SIDE);
    await swipe(page, LEFT_SIDE, RIGHT_SIDE);
    await settledOn(page, "Steps");
    await swipeTo("Ingredients", LEFT_SIDE, RIGHT_SIDE);
  });

  test("the switch stays put between long and short tabs, until the page scrolls up", async ({
    page,
  }) => {
    // Tall enough that Info can't fill the screen under the switch on its own.
    await page.setViewportSize({ ...PHONE, height: 1180 });
    // On a whole pixel, scrolling puts the switch's place exactly where the page goes back to.
    const offPixel = (await settled(page, () => switchTop(page))) % 1;

    await page.evaluate((by) => (document.body.style.paddingTop = `${by}px`), 1 - offPixel);
    const atRest = await gap(page, "Ingredients");
    const scrollTo = async (top: number) => {
      await page.evaluate((to) => window.scrollTo(0, to), top);
      await settled(page, () => page.evaluate(() => window.scrollY));
    };

    await tab(page, "Info").click();
    await settledOn(page, "Info");
    const ownHeight = await pageHeight(page);

    await tab(page, "Steps").click();
    await toBottom(page);
    await swipe(page, RIGHT_SIDE, LEFT_SIDE);
    await settledOn(page, "Info");
    await expectAtSwitch(page);
    const place = await settled(page, () => switchTop(page));
    const switchTo = async (name: TabName) => {
      await tab(page, name).click();
      await settledOn(page, name);
      expect(await settled(page, () => switchTop(page))).toBeCloseTo(place, 0);
      expect(await gap(page, name)).toBe(atRest);
    };

    const start = await page.evaluate(() => window.scrollY);

    await switchTo("Steps");
    // Down the steps and back to their start, where the switch is at its place again.
    await scrollTo(start + 300);
    await scrollTo(start);
    await switchTo("Info");
    await switchTo("Steps");
    await switchTo("Info");

    await scrollTo(0);
    await expect.poll(() => pageHeight(page)).toBe(ownHeight);
    expect(await switchTop(page)).toBeGreaterThan(place + 50);
  });

  test("a short tab keeps no more empty page than its switch at the top needs", async ({
    page,
  }) => {
    const left = () =>
      page.evaluate(
        () => document.documentElement.scrollHeight - window.innerHeight - window.scrollY
      );

    await tab(page, "Info").click();
    await settledOn(page, "Info");
    const ownHeight = await pageHeight(page);

    // Just far enough down the steps for the switch to reach the window's top.
    await tab(page, "Steps").click();
    const past = await switchTop(page);

    await page.evaluate((top) => window.scrollTo(0, top), past);
    await tab(page, "Info").click();
    await settledOn(page, "Info");
    await expectAtSwitch(page);
    // What is left to scroll is the page's own room for the dock.
    expect(await left()).toBeLessThan(200);

    await page.evaluate(() => window.scrollTo(0, 0));
    await expect.poll(() => pageHeight(page)).toBe(ownHeight);
  });

  test("a flick faster than a frame doesn't press what it started on", async ({ page }) => {
    const errors: Error[] = [];

    page.on("pageerror", (error) => errors.push(error));
    const tick = tickOf(page, "Spice 3");

    await tick.scrollIntoViewIfNeeded();
    const row = (await page
      .getByText("Spice 3", { exact: true })
      .filter({ visible: true })
      .boundingBox())!;
    const y = row.y + row.height / 2;

    // From the tick itself, then across the row to the next tab.
    await flick(page, { x: 48, y }, { x: 170, y });
    await settledOn(page, "Ingredients");
    await expect(tick).not.toBeChecked();
    await flick(page, { x: 300, y }, { x: 120, y });
    await settledOn(page, "Steps");
    await tab(page, "Ingredients").click();
    await expect(tick).not.toBeChecked();
    expect(errors).toEqual([]);
  });

  test("the shortest drag doesn't tick the row it started on", async ({ page }) => {
    const row = page.getByText("Spice 3", { exact: true }).filter({ visible: true });

    await row.scrollIntoViewIfNeeded();
    const box = (await row.boundingBox())!;
    const from = { x: box.x + 10, y: box.y + box.height / 2 };

    await swipe(page, from, { x: from.x + 12, y: from.y }, { slow: true });
    await settledOn(page, "Ingredients");
    await expect(tickOf(page, "Spice 3")).not.toBeChecked();
    // A tap on the same spot still ticks it.
    await page.touchscreen.tap(from.x, from.y);
    await expect(tickOf(page, "Spice 3")).toBeChecked();
  });

  test("a tab picked while another finger drags ends the drag", async ({ page }) => {
    const { send, release } = await touches(page);
    const info = (await tab(page, "Info").boundingBox())!;
    const tap = { x: info.x + info.width / 2, y: info.y + info.height / 2, id: 2 };
    const drag = (x: number) => ({ x, y: 600, id: 1 });

    await send("touchStart", drag(320));
    for (const x of [300, 260, 220]) await send("touchMove", drag(x));
    await expect.poll(() => leftOf(panel(page, "Ingredients"))).toBeLessThan(GUTTER);
    await send("touchStart", drag(220), tap);
    await send("touchEnd", tap);
    await settledOn(page, "Info");

    // The finger that is still down moves nothing, and lets go of nothing.
    for (const x of [180, 120]) await send("touchMove", drag(x));
    await settledOn(page, "Info");
    await send("touchEnd");
    await settledOn(page, "Info");
    await release();
    await swipe(page, LEFT_SIDE, RIGHT_SIDE);
    await settledOn(page, "Steps");
  });

  /** Ways the browser takes a finger from the page without a pointerup or a pointercancel. */
  const TAKEN: Record<string, (page: Page) => Promise<void>> = {
    "loses its capture": (page) =>
      page.evaluate(() => {
        const area = document.querySelector("[data-captured]")!;

        area.releasePointerCapture(Number(area.getAttribute("data-captured")));
      }),
    "is left on a hidden page": (page) =>
      page.evaluate(() => {
        Object.defineProperty(document, "visibilityState", { value: "hidden", configurable: true });
        document.dispatchEvent(new Event("visibilitychange"));
        Reflect.deleteProperty(document, "visibilityState");
      }),
  };

  for (const [name, take] of Object.entries(TAKEN)) {
    test(`a drag that ${name} springs back, and the tabs still switch`, async ({ page }) => {
      const errors: Error[] = [];

      page.on("pageerror", (error) => errors.push(error));
      await page.evaluate(() =>
        document.addEventListener("gotpointercapture", ({ target, pointerId }) =>
          (target as Element).setAttribute("data-captured", String(pointerId))
        )
      );
      const { send, release } = await touches(page);
      const drag = (x: number, y = 600) => ({ x, y, id: 1 });

      await send("touchStart", drag(320));
      for (const x of [300, 260, 220]) await send("touchMove", drag(x));
      await expect.poll(() => leftOf(panel(page, "Ingredients"))).toBeLessThan(GUTTER);
      await take(page);

      // The finger moves nothing any more, and lifts outside the panels. Chromium tells of a
      // released capture with the next move.
      await send("touchMove", drag(160));
      await settledOn(page, "Ingredients");
      await send("touchMove", drag(160, 20));
      await send("touchEnd");
      await release();

      await tab(page, "Info").click();
      await settledOn(page, "Info");
      await swipe(page, LEFT_SIDE, RIGHT_SIDE);
      await settledOn(page, "Steps");
      expect(errors).toEqual([]);
    });
  }

  test("a second finger neither moves nor ends a swipe", async ({ page }) => {
    const { send, release } = await touches(page);
    const first = { x: 220, y: 600, id: 1 };
    const ingredients = () => leftOf(panel(page, "Ingredients"));

    await send("touchStart", { ...first, x: 320 });
    for (const x of [300, 260, 220]) await send("touchMove", { ...first, x });
    await expect.poll(ingredients).toBeLessThan(GUTTER);
    const dragged = await settled(page, ingredients);

    const second = { x: 300, y: 500, id: 2 };

    await send("touchStart", first, { ...second, x: 100 });
    for (const x of [130, 200, 300]) await send("touchMove", first, { ...second, x });
    expect(await settled(page, ingredients)).toBe(dragged);
    await send("touchEnd", second);
    expect(await settled(page, ingredients)).toBe(dragged);

    for (const x of [160, 100]) await send("touchMove", { ...first, x });
    await send("touchEnd");
    await settledOn(page, "Steps");
    await release();
  });

  test("a pinch zooms and leaves the tab alone", async ({ page }) => {
    const { send, release } = await touches(page);
    const apart = (by: number): Finger[] => [
      { x: 190 - by, y: 600, id: 1 },
      { x: 190 + by, y: 600, id: 2 },
    ];

    // Two fingers: Chromium on Linux ignores CDP's own synthetic pinch by touch.
    await send("touchStart", ...apart(20));
    for (let move = 1; move <= MOVES; move++) {
      await send("touchMove", ...apart(20 + move * 10));
      await page.waitForTimeout(QUICK_MOVE_MS);
    }
    await send("touchEnd");
    await release();
    await expect.poll(() => page.evaluate(() => window.visualViewport!.scale)).toBeGreaterThan(1.5);
    const offsetLeft = await page.evaluate(() => window.visualViewport!.offsetLeft);

    await settledOn(page, "Ingredients", Math.round(GUTTER - offsetLeft));
  });

  test("what scrolls sideways keeps its own drag", async ({ page }) => {
    const row = page
      .getByRole("listitem")
      .filter({ hasText: "Spice 3", visible: true })
      .filter({ has: page.getByRole("checkbox", { name: "Spice 3", exact: true }) });

    // Nothing in a seeded recipe is this wide, so one row is made to be.
    await row.evaluate((node) => {
      node.style.overflowX = "auto";
      (node.firstElementChild as HTMLElement).style.width = "900px";
    });
    await row.scrollIntoViewIfNeeded();
    const box = (await row.boundingBox())!;
    const y = box.y + box.height / 2;

    await swipe(
      page,
      { x: 300, y },
      { x: 80, y },
      { midway: () => settledOn(page, "Ingredients") }
    );
    await settledOn(page, "Ingredients");
    expect(await row.evaluate((node) => node.scrollLeft)).toBeGreaterThan(100);
  });

  test("a touch that starts at the screen's edge is the browser's", async ({ page }) => {
    await swipe(page, { x: PHONE.width - 10, y: 600 }, LEFT_SIDE, {
      midway: () => settledOn(page, "Ingredients"),
    });
    await settledOn(page, "Ingredients");
    await tab(page, "Steps").click();
    await swipe(page, { x: 10, y: 600 }, RIGHT_SIDE, { midway: () => settledOn(page, "Steps") });
    await settledOn(page, "Steps");
  });
});

for (const [screen, viewport] of [
  ["phone", { width: 430, height: 932 }],
  ["desktop", { width: 1440, height: 1300 }],
] as const) {
  test(`on a ${screen} a switch to a shorter tab never moves a partly scrolled page`, async ({
    page,
  }) => {
    await page.setViewportSize(viewport);
    await page.goto(`/recipes/${recipeId}`);
    await tab(page, "Info").click();
    await expect(cardOf(page, "credits-card")).toBeVisible();

    const scrollY = () => settled(page, () => page.evaluate(() => window.scrollY));
    const scrollTo = async (top: number) => {
      await page.evaluate((to) => window.scrollTo(0, to), top);

      return scrollY();
    };
    // How far Info scrolls on its own, and where a switch would go back to.
    const ownEnd = await scrollTo(100_000);
    const top = await scrollTo(0);
    const atSwitch = (await switchTop(page)) - SWITCH_PLACE[screen];
    const from = Math.round((ownEnd + atSwitch) / 2);

    expect(top).toBe(0);
    expect(from).toBeGreaterThan(ownEnd + 20);
    expect(from).toBeLessThan(atSwitch - 20);

    await tab(page, "Steps").click();
    expect(await scrollTo(from)).toBe(from);
    const before = await switchTop(page);

    await tab(page, "Info").click();
    await expect(cardOf(page, "credits-card")).toBeVisible();
    expect(await scrollY()).toBe(from);
    expect(await switchTop(page)).toBeCloseTo(before, 0);
    expect(await scrollTo(100_000)).toBeLessThanOrEqual(from + 1);

    // Every bit scrolled back up is gone from the page's end.
    for (const up of [Math.round((from + ownEnd) / 2), ownEnd + 5]) {
      expect(await scrollTo(up)).toBe(up);
      expect(await scrollTo(100_000)).toBeLessThanOrEqual(up + 1);
    }
    await scrollTo(0);
    expect(await scrollTo(100_000)).toBe(ownEnd);
  });
}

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
  const { url, context, page } = await shareLinkPage(browser, { hasTouch: true });

  try {
    await page.goto(url);
    await expect(cardOf(page, "ingredients-card")).toBeVisible();
    await swipe(page, RIGHT_SIDE, LEFT_SIDE);
    await settledOn(page, "Steps");
    await toBottom(page);
    await expectSwitchGone(page);
    await swipe(page, RIGHT_SIDE, LEFT_SIDE);
    await selected(page, "Info");
    await expectAtSwitch(page);

    await page.setViewportSize({ width: 1024, height: 768 });
    await page.goto(url);
    await expect(cardOf(page, "steps-card")).toBeVisible();
    const box = (await panel(page, "Steps").boundingBox())!;
    const y = box.y + 40;

    await swipe(page, { x: box.x + box.width - 30, y }, { x: box.x + 30, y });
    await selected(page, "Info");
  } finally {
    await context.close();
  }
});
