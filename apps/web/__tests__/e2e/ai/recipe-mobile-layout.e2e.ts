/**
 * The phone recipe layout and its cooking mode, end to end (ticket 13 of
 * .scratch/recipe-mobile-layout): the Glance Bar answers above the fold, the
 * cards follow cooking order, the floating cook pill stays reachable and
 * covers nothing it must not, cooking mode pages its steps with both swipes
 * and a visible way back, Ready At exists only inside a Cooking Session, and
 * a Hidden Item leaves the Glance Bar with the card.
 *
 * The tint opt-out is deliberately not covered here — ticket 15 owns it, and
 * its no-flash paths live in the offline project.
 */
import type { BrowserContext, Page } from "@playwright/test";

import type { AIE2EStack } from "./fixture";
import { clearDevicePreferences, setDevicePreferences } from "../harness/device-preferences";
import { openTab, waitForRecipe } from "../harness/recipes";
import { callTrpc } from "../harness/trpc";
import { expect, test } from "./fixture";
import { setAutomaticEnrichment } from "./recipe-enrichment-support";

test.describe.configure({ mode: "serial" });

const PHONE_VIEWPORT = { width: 390, height: 844 };

const RECIPE = {
  name: "Phone Layout Bake",
  description: "A deterministic recipe for the phone layout spec.",
  url: "https://example.com/phone-layout-bake",
  servings: 4,
  prepMinutes: 10,
  cookMinutes: 20,
  totalMinutes: 45,
  calories: 640,
  // Numeric columns travel as strings through the insert contract.
  fat: "20",
  carbs: "70",
  protein: "30",
  systemUsed: "metric",
  recipeIngredients: [
    { ingredientName: "Strong flour", ingredientId: null, amount: 500, unit: "g", order: 0 },
    { ingredientName: "Lukewarm water", ingredientId: null, amount: 320, unit: "ml", order: 1 },
  ],
  steps: [
    { step: "Mix the flour and water into a shaggy dough.", order: 0, systemUsed: "metric" },
    { step: "Rest the dough for 40 minutes under a cloth.", order: 1, systemUsed: "metric" },
    { step: "Bake until deep brown and hollow-sounding.", order: 2, systemUsed: "metric" },
  ],
  tags: [],
  cuisines: [],
  categories: ["Dinner"],
  images: [],
  videos: [],
};

let stack: AIE2EStack;
let context: BrowserContext;
let page: Page;
let recipeId: string;

/** Touch-flavoured swipe: the handlers deliberately ignore mouse pointers. */
async function swipe(deltaX: number, deltaY: number): Promise<void> {
  // The pointer handlers live on cooking mode's content area — the shell's
  // middle flex cell; the dialog's is the last one mounted.
  await page
    .locator("div.min-h-0.flex-1.overflow-hidden > *")
    .last()
    .evaluate(
      (element, delta) => {
        const rect = element.getBoundingClientRect();
        const startX = rect.left + rect.width / 2;
        const startY = rect.top + rect.height / 2;
        const options = { bubbles: true, cancelable: true, pointerType: "touch" as const };

        const startTouch = new Touch({
          identifier: 1,
          target: element,
          clientX: startX,
          clientY: startY,
        });
        const endTouch = new Touch({
          identifier: 1,
          target: element,
          clientX: startX + delta.x,
          clientY: startY + delta.y,
        });

        // Two gestures share the area: the horizontal swipe listens to pointer
        // events on the shell, the vertical paging to touch events on the step
        // view, which reads the start point from `touches`.
        element.dispatchEvent(
          new PointerEvent("pointerdown", { ...options, clientX: startX, clientY: startY })
        );
        element.dispatchEvent(
          new TouchEvent("touchstart", {
            bubbles: true,
            cancelable: true,
            touches: [startTouch],
            targetTouches: [startTouch],
            changedTouches: [startTouch],
          })
        );
        element.dispatchEvent(
          new PointerEvent("pointerup", {
            ...options,
            clientX: startX + delta.x,
            clientY: startY + delta.y,
          })
        );
        element.dispatchEvent(
          new TouchEvent("touchend", {
            bubbles: true,
            cancelable: true,
            changedTouches: [endTouch],
          })
        );
      },
      { x: deltaX, y: deltaY }
    );
}

function boxesOverlap(
  a: { x: number; y: number; width: number; height: number },
  b: { x: number; y: number; width: number; height: number }
): boolean {
  return a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
}

test.beforeAll(async ({ aiStack, browser }) => {
  stack = aiStack;
  await setAutomaticEnrichment(stack, {});

  // Everything the spec asserts is phone behaviour, so the shared desktop
  // context stays unused and this suite drives its own phone-sized one.
  context = await browser.newContext({
    baseURL: stack.baseURL,
    storageState: { cookies: stack.ownerCookies, origins: [] },
    serviceWorkers: "allow",
    viewport: PHONE_VIEWPORT,
    hasTouch: true,
  });
  page = await context.newPage();

  // Seed through the same mutation the recipe form uses: full control over
  // times, servings, nutrition and source, no AI involved.
  recipeId = await callTrpc<string>(stack.baseURL, stack.ownerCookies, "recipes.create", RECIPE);

  // The mutation answers before the transaction lands; wait for the rows.
  await waitForRecipe(
    stack.baseURL,
    stack.ownerCookies,
    recipeId,
    (recipe) => recipe.steps.length === RECIPE.steps.length
  );
});

test.afterAll(async () => {
  await context?.close();
});

test("the Glance Bar answers above the fold and the cards follow cooking order", async () => {
  await page.goto(`/recipes/${recipeId}`);

  const glanceBar = page.getByTestId("glance-bar").filter({ visible: true });

  await expect(glanceBar).toBeVisible();
  await expect(glanceBar).toContainText("45m");
  await expect(glanceBar).toContainText("4");
  await expect(glanceBar).toContainText("640");

  // Above the fold: the whole answer arrives before any scrolling.
  const barBox = await glanceBar.boundingBox();

  expect(barBox).not.toBeNull();
  expect(barBox!.y + barBox!.height).toBeLessThan(PHONE_VIEWPORT.height);

  // Visible ones only: the hidden desktop tree has its own tabs. The recipe has no notes,
  // provenance or cookbook, so Info draws the rating, nutrition, category and credits cards.
  await expect(page.getByRole("tab").filter({ visible: true })).toHaveText([
    "Ingredients",
    "Steps",
    "Info",
  ]);
  await expect(page.getByTestId("ingredients-card").filter({ visible: true })).toBeVisible();
  for (const card of ["steps-card", "rating-card", "nutrition-card", "credits-card"]) {
    await expect(page.getByTestId(card).filter({ visible: true })).toHaveCount(0);
  }

  await openTab(page, "Info");
  await expect(page.locator("h2:visible")).toHaveText(["Nutrition"]);
  for (const card of ["rating-card", "classification-card", "credits-card"]) {
    await expect(page.getByTestId(card).filter({ visible: true })).toBeVisible();
  }
  await openTab(page, "Ingredients");
});

test("the cook pill stays reachable at full scroll and covers neither nav nor timers", async () => {
  // This suite is serial on one shared page, so the page arrives during the
  // test before this one; the timed step is on the Steps tab.
  await openTab(page, "Steps");

  // A running timer first, so the corner the dock rises into is occupied.
  // Both page trees render the chip; only the phone tree's copy is visible.
  // The chip exists only once the timer keywords arrive; before that
  // "40 minutes" is plain step text, and clicking it ticks the step off.
  const timerChip = page
    .locator("[data-slot=chip]")
    .filter({ hasText: /^40 minutes$/ })
    .locator("visible=true")
    .first();

  await expect(async () => {
    await timerChip.scrollIntoViewIfNeeded();
    await timerChip.click();
  }).toPass({ timeout: 20_000 });

  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await page.waitForTimeout(600);

  const cookPill = page.getByRole("button", { name: "Cook", exact: true });

  await expect(cookPill).toBeVisible();

  const cookBox = await cookPill.boundingBox();
  const navBox = await page.locator("div.z-\\[60\\] ul >> visible=true").last().boundingBox();

  expect(cookBox).not.toBeNull();
  expect(navBox).not.toBeNull();
  expect(boxesOverlap(cookBox!, navBox!)).toBe(false);

  // The timer dock floats in the opposite corner; the pill must not sit on
  // it. The collapsed dock is the button carrying the mono countdown.
  const dock = page
    .locator("button")
    .filter({ has: page.locator("span.font-mono") })
    .last();

  await expect(dock).toBeVisible();

  const dockBox = await dock.boundingBox();

  expect(boxesOverlap(cookBox!, dockBox!)).toBe(false);
});

test("cooking mode pages its steps, keeps both swipes, and projects Ready At only there", async () => {
  await page.getByRole("button", { name: "Cook", exact: true }).click();

  // Everything cooking mode shows is asserted inside its dialog — the page
  // trees underneath keep their own copies of most of these strings.
  const dialog = page.getByRole("dialog");

  // Step one fills the page; the next step peeks, faded, at the bottom edge.
  await expect(dialog.getByText(RECIPE.steps[0]!.step).first()).toBeVisible();
  await expect(dialog.getByText("Rest the dough").first()).toBeVisible();
  await expect(dialog.getByText(/Ready around/)).toBeVisible();
  await expect(dialog.getByText("1 / 3")).toBeVisible();

  // The bottom bar fits a phone: keep-screen-on sits clear of Next step.
  const awakeBox = await dialog.getByRole("button", { name: "Keep screen awake" }).boundingBox();
  const nextBox = await dialog.getByRole("button", { name: "Next step" }).boundingBox();

  expect(boxesOverlap(awakeBox!, nextBox!)).toBe(false);

  // The vertical swipe pages forward.
  await swipe(0, -120);
  await expect(dialog.getByText("2 / 3")).toBeVisible();

  // The visible way back for a cook who never discovers the gesture.
  await dialog.getByRole("button", { name: "Back", exact: true }).click();
  await expect(dialog.getByText("1 / 3")).toBeVisible();

  // The horizontal swipe reaches the ingredients and comes back.
  await swipe(-120, 0);
  await expect(dialog.getByText("Strong flour").first()).toBeVisible();
  await swipe(120, 0);
  await expect(dialog.getByText(RECIPE.steps[0]!.step).first()).toBeVisible();

  // Ready At belongs to the Cooking Session alone: closing it ends the
  // session, and the recipe page makes no claim.
  await dialog.getByRole("button", { name: "Close", exact: true }).click();
  await expect(page.getByText(/Ready around/)).toHaveCount(0);
});

test("hiding Nutrition Information takes the card and the Glance Bar's calories together", async () => {
  // A phone-sized window, but the browser's user agent is a desktop's.
  await setDevicePreferences(stack.baseURL, stack.ownerCookies, "desktop", {
    hiddenItems: ["nutrition"],
  });

  try {
    await page.goto(`/recipes/${recipeId}`);

    const glanceBar = page.getByTestId("glance-bar").filter({ visible: true });

    await expect(glanceBar).toBeVisible();
    await expect(glanceBar).toContainText("45m");
    await expect(glanceBar).not.toContainText("640");
    await expect(page.locator("h2:visible").filter({ hasText: "Nutrition" })).toHaveCount(0);
  } finally {
    await clearDevicePreferences();
  }
});

test("tapping the servings opens a panel that multiplies the recipe or takes any number or multiplier (#682)", async () => {
  await page.goto(`/recipes/${recipeId}`);

  // Both page trees render the control; only the phone tree's copy is visible.
  const figure = (servings: string) =>
    page.getByRole("button", { name: `${servings} servings`, exact: true }).locator("visible=true");
  const panel = page.getByRole("dialog", { name: "Servings" });

  await figure("4").click();
  await panel.getByRole("button", { name: "2×" }).click();
  await expect(panel).toBeHidden();
  await expect(figure("8")).toBeVisible();

  // Typed servings apply as they are typed, so closing the panel keeps them.
  await figure("8").click();
  await panel.getByRole("textbox", { name: "Servings" }).fill("1,5");
  await page.keyboard.press("Escape");
  await expect(panel).toBeHidden();
  await expect(figure("1.5")).toBeVisible();

  // A multiplier counts from the recipe's own 4 servings, whatever is shown.
  await figure("1.5").click();
  await panel.getByRole("textbox", { name: "Multiplier" }).fill("2,5");
  await expect(panel.getByRole("textbox", { name: "Servings" })).toHaveValue("10");
  await page.keyboard.press("Enter");
  await expect(panel).toBeHidden();
  await expect(figure("10")).toBeVisible();
});

test("a time inside bold text is a timer chip that starts, on the page and in cooking mode", async () => {
  const id = await callTrpc<string>(stack.baseURL, stack.ownerCookies, "recipes.create", {
    ...RECIPE,
    name: "Bold Timer Bake",
    url: "https://example.com/bold-timer-bake",
    steps: [
      { step: "Rest the dough **5 minutes** under a cloth.", order: 0, systemUsed: "metric" },
      { step: "Cool the loaf **10 minutes** before slicing.", order: 1, systemUsed: "metric" },
    ],
  });

  await waitForRecipe(stack.baseURL, stack.ownerCookies, id, (recipe) => recipe.steps.length === 2);
  await page.goto(`/recipes/${id}`);
  await openTab(page, "Steps");

  // The chip sits inside the bold text; both page trees draw it, only the phone's is visible.
  const onPage = page.locator("strong [data-slot=chip]").filter({ hasText: /^5 minutes$/ });

  await onPage.locator("visible=true").first().click();
  await expect(
    page
      .locator("strong [data-slot=chip]")
      .filter({ hasText: /^\d+:\d\d$/ })
      .locator("visible=true")
  ).toHaveCount(1);

  await page.getByRole("button", { name: "Cook", exact: true }).click();
  const dialog = page.getByRole("dialog");

  await dialog.getByRole("button", { name: "Next step" }).click();
  await expect(dialog.getByText("2 / 2")).toBeVisible();
  await dialog
    .locator("strong [data-slot=chip]")
    .filter({ hasText: /^10 minutes$/ })
    .locator("visible=true")
    .click();
  await expect(
    dialog
      .locator("strong [data-slot=chip]")
      .filter({ hasText: /^(9:\d\d|10:00)$/ })
      .locator("visible=true")
  ).toHaveCount(1);
  await dialog.getByRole("button", { name: "Close", exact: true }).click();
});
