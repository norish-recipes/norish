/**
 * Planning from the dashboard reaches the calendar page's own cached range
 * (issue #583).
 *
 * The calendar page's range is fetched when the page is visited and stays in
 * the cache — and in the persisted Offline Cache — while the user is on the
 * dashboard. A recipe planned there used to reach only the ranges with a
 * mounted subscription: the calendar page's range learned of it from nothing
 * but its next successful refetch, so a refetch that failed, or a range served
 * without one, showed a plan that was not there. The create's own result now
 * places the item in every cached range, so the calendar shows it even when
 * its refetch cannot be answered.
 */
import type { Locator, Page } from "@playwright/test";

import { dateKey, parseDateKey } from "@norish/shared/lib/helpers";

import type { Plan } from "../harness/plans";
import { readOfflineStore } from "../harness/offline-store";
import { removePlans } from "../harness/plans";
import { fingerFor, glide } from "../harness/pointer";
import { settled } from "../harness/settled";
import { callTrpc, queryTrpc } from "../harness/trpc";
import { seedRecipe } from "./cookbooks-support";
import { expect, test } from "./fixture";

test.describe.configure({ mode: "serial" });

const NAME = `Planned Stew ${Date.now()}`;

/**
 * Whether a calendar range in the persisted query cache in IndexedDB holds
 * `text` yet. Only the ranges count: a recipe's name is persisted with the
 * recipe lists long before the plan is.
 */
async function persistedCalendarHolds(page: Page, text: string): Promise<boolean> {
  // One `keyval` entry per persisted read; other entries hold no `query`.
  type Persisted = { query?: { queryKey: unknown; state: { data: unknown } } };
  const ranges = ((await readOfflineStore(page, "keyval")) as Persisted[])
    .flatMap((entry) => (entry?.query ? [entry.query] : []))
    .filter((query) => JSON.stringify(query.queryKey).includes("listItems"));

  return ranges.some((query) => JSON.stringify(query.state.data).includes(text));
}

async function visitCalendar(page: Page): Promise<void> {
  await page.getByRole("link", { name: "Calendar" }).click();
  await page.waitForURL(/\/calendar/);
}

test("a recipe planned on the dashboard shows on the calendar page from the cache alone", async ({
  browser,
  aiStack,
}) => {
  // The service worker is bypassed on purpose: a page it controls fetches
  // through it, out of reach of the route below that has to fail the refetch.
  // The cache under test is the persisted query cache, which needs no worker.
  const context = await browser.newContext({
    baseURL: aiStack.baseURL,
    storageState: { cookies: aiStack.ownerCookies, origins: [] },
    serviceWorkers: "block",
  });
  const page = await context.newPage();
  const recipeId = await seedRecipe(NAME);
  const today = new Date().toLocaleDateString("en-CA");

  try {
    // Today's Dinner offers Add Recipe only while nothing is planned there.
    await removePlans(
      aiStack.baseURL,
      aiStack.ownerCookies,
      (plan) => plan.date === today && plan.slot === "Dinner"
    );
    await page.goto("/");
    await expect(page.locator("[data-recipe-card]").filter({ hasText: NAME })).toBeVisible();

    // The calendar page's range enters the cache on a first visit.
    await visitCalendar(page);
    await expect(
      page.getByRole("heading", { name: /calendar/i }).or(page.locator("main"))
    ).toBeVisible();
    await expect(page.getByText(NAME)).toHaveCount(0);

    // Back on the dashboard, today's dinner is planned through the Today section.
    await page.getByRole("link", { name: "Home" }).click();
    await page.waitForURL((url) => url.pathname === "/");
    await page.getByRole("button", { name: "Add Recipe Dinner" }).click();

    const dialog = page.getByRole("dialog");

    await expect(dialog).toBeVisible();
    await dialog.getByRole("button").filter({ hasText: NAME }).first().click();

    // Planning opens Add to Groceries for the recipe: After planning a recipe's
    // default. Closing it leaves the plan in place.
    const groceries = page.getByRole("dialog", { name: "Add to Groceries" });

    await expect(groceries).toBeVisible();
    await groceries.getByRole("button", { name: "Close panel" }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(page.getByText(NAME).first()).toBeVisible();

    // From here on the calendar range cannot be refetched: what the page shows
    // is what the cache holds.
    let refetches = 0;

    await page.route(
      (url) => url.pathname.includes("/api/trpc/") && url.pathname.includes("calendar.listItems"),
      (route) => {
        refetches += 1;
        void route.abort("failed");
      }
    );

    await visitCalendar(page);
    await expect(page.getByText(NAME).first()).toBeVisible();
    expect(refetches).toBeGreaterThan(0);

    // A reload restores the persisted cache: the plan is still there. The copy
    // in IndexedDB is written after the cache changes, and by this point in the
    // project it is large, so the reload waits until a range there holds the plan.
    await expect.poll(() => persistedCalendarHolds(page, NAME)).toBe(true);
    await page.reload();
    await expect(page.getByText(NAME).first()).toBeVisible();
  } finally {
    await context.close();
    await removePlans(aiStack.baseURL, aiStack.ownerCookies, (plan) => plan.recipeId === recipeId);
  }
});

function shiftDay(day: string, days: number): string {
  const date = parseDateKey(day);

  date.setDate(date.getDate() + days);

  return dateKey(date);
}

test("plans dragged out of one slot after a slot-mate's delete move there and stay after a reload", async ({
  browser,
  aiStack,
}) => {
  const across = `Dragged Stew ${Date.now()}`;
  const down = `Dropped Soup ${Date.now()}`;
  const gone = `Deleted Pie ${Date.now()}`;
  const ids = {
    [across]: await seedRecipe(across),
    [down]: await seedRecipe(down),
    [gone]: await seedRecipe(gone),
  };
  const context = await browser.newContext({
    baseURL: aiStack.baseURL,
    storageState: { cookies: aiStack.ownerCookies, origins: [] },
    // Tall enough that neither end of a drag lies under the calendar's band.
    viewport: { width: 1280, height: 1200 },
  });
  const page = await context.newPage();
  const card = (day: string) => page.locator(`[data-day-key="${day}"]`);
  const rowOf = (day: string) => page.locator("[data-index]").filter({ has: card(day) });
  const plannedDate = async (recipeId: string) => {
    const items = await queryTrpc<Array<{ date: string; recipeId: string | null }>>(
      aiStack.baseURL,
      aiStack.ownerCookies,
      "calendar.listItems",
      { startISO: "2000-01-01", endISO: "2999-12-31" }
    );

    return items.find((item) => item.recipeId === recipeId)?.date;
  };
  const centre = (box: { x: number; y: number; width: number; height: number }) => ({
    x: box.x + box.width / 2,
    y: box.y + box.height / 2,
  });

  // Centres both ends in their scroller: dnd-kit auto-scrolls a drag near its edge.
  async function bringIntoView(from: Locator, to: Locator) {
    const target = await to.elementHandle();

    await from.evaluate((source, other) => {
      let scroller = source.parentElement;

      const scrolls = (el: HTMLElement) =>
        /(auto|scroll)/.test(getComputedStyle(el).overflowY) && el.scrollHeight > el.clientHeight;

      while (scroller && !scrolls(scroller)) {
        scroller = scroller.parentElement;
      }
      const box = (scroller ?? document.documentElement).getBoundingClientRect();
      const viewportCentre = scroller ? box.top + box.height / 2 : window.innerHeight / 2;
      const [a, b] = [source.getBoundingClientRect(), other.getBoundingClientRect()];
      const pairCentre = (Math.min(a.top, b.top) + Math.max(a.bottom, b.bottom)) / 2;

      (scroller ?? window).scrollBy(0, pairCentre - viewportCentre);
    }, target);
  }

  // Both ends in view and settled first, so nothing scrolls between pointer down and up.
  async function drag(name: string, to: string) {
    const item = page.getByText(name);

    await bringIntoView(item, card(to));
    const start = centre(await settled(page, () => item.boundingBox()));
    const end = centre(await settled(page, () => card(to).boundingBox()));
    const lifted = { x: start.x + 12, y: start.y };
    const mouse = await fingerFor(page, "mouse");

    // The desktop pointer sensor starts a drag only after 8 px of movement.
    await mouse.down(start);
    await glide(page, mouse, start, lifted);
    await glide(page, mouse, lifted, end);
    await mouse.up();
  }

  try {
    await page.goto("/calendar");
    // Today as the page reads it, once it has loaded, so a run across midnight agrees with it.
    const today = await page.evaluate(() => {
      const now = new Date();

      return [now.getFullYear(), now.getMonth(), now.getDate()] as const;
    });
    const todayKey = dateKey(new Date(...today));

    // One slot: a delete or move renumbers its slot-mates, whose next writes must still apply.
    for (const name of [across, down, gone]) {
      await callTrpc(aiStack.baseURL, aiStack.ownerCookies, "calendar.createItem", {
        date: todayKey,
        slot: "Dinner",
        itemType: "recipe",
        recipeId: ids[name],
      });
    }
    await page.reload();
    for (const name of [across, down, gone]) {
      await expect(card(todayKey).getByText(name)).toBeVisible();
    }

    await card(todayKey).getByText(gone).click();
    const editor = page.getByRole("dialog", { name: "Edit Planned Recipe" });

    await editor.getByRole("button", { name: "Delete" }).click();
    // The closing drawer holds body at pointer-events: none until it has left.
    await expect(editor).toBeHidden();
    await expect(card(todayKey).getByText(gone)).toHaveCount(0);
    await expect.poll(() => plannedDate(ids[gone]!)).toBeUndefined();

    // Whatever the weekday: a neighbour in today's row, and the day under today in the next.
    const todayRow = await rowOf(todayKey).getAttribute("data-index");
    const after = shiftDay(todayKey, 1);
    const beside =
      (await rowOf(after).getAttribute("data-index")) === todayRow ? after : shiftDay(todayKey, -1);
    const rowLength = await rowOf(todayKey).locator("[data-day-key]").count();
    const below = shiftDay(todayKey, rowLength);
    const twice = shiftDay(beside, rowLength);
    const targets = { [across]: twice, [down]: below };

    await drag(down, below);
    await expect(card(below).getByText(down)).toBeVisible();
    await expect(card(todayKey).getByText(down)).toHaveCount(0);
    await expect.poll(() => plannedDate(ids[down]!)).toBe(below);

    // One plan twice: the first move reaches the server only after the second drop, as on a
    // slow network; any later request passes straight through.
    let dropSecond!: () => void;
    const secondDropped = new Promise<void>((resolve) => (dropSecond = resolve));
    let moves = 0;

    await page.route(
      (url) => url.pathname.includes("calendar.moveItem"),
      async (route) => {
        if (++moves === 1) await secondDropped;
        await route.continue();
      }
    );
    await drag(across, beside);
    await expect(card(beside).getByText(across)).toBeVisible();
    await drag(across, twice);
    await expect(card(twice).getByText(across)).toBeVisible();
    dropSecond();
    await expect.poll(() => plannedDate(ids[across]!)).toBe(twice);
    await expect(card(beside).getByText(across)).toHaveCount(0);

    await page.reload();
    for (const [name, day] of Object.entries(targets)) {
      await expect(card(day).getByText(name)).toBeVisible();
    }
    await expect(card(todayKey).getByText(across)).toHaveCount(0);
    await expect(card(todayKey).getByText(down)).toHaveCount(0);
    await expect(page.getByText(gone)).toHaveCount(0);
  } finally {
    await context.close();
    // The drags leave the plans on other days, where a later spec's Today could draw them.
    await removePlans(aiStack.baseURL, aiStack.ownerCookies, (plan) =>
      Object.values(ids).includes(plan.recipeId ?? "")
    );
  }
});

test("a note saved with a new title and a new day keeps both after a reload", async ({
  browser,
  aiStack,
}) => {
  const before = `Plain note ${Date.now()}`;
  const after = `Renamed note ${Date.now()}`;
  const context = await browser.newContext({
    baseURL: aiStack.baseURL,
    storageState: { cookies: aiStack.ownerCookies, origins: [] },
    viewport: { width: 1280, height: 900 },
  });
  const page = await context.newPage();
  const ours = (plan: Plan) => plan.title === before || plan.title === after;

  try {
    await page.goto("/calendar");
    const today = await page.evaluate(() => new Date().toLocaleDateString("en-CA"));

    await callTrpc(aiStack.baseURL, aiStack.ownerCookies, "calendar.createItem", {
      date: today,
      slot: "Snack",
      itemType: "note",
      title: before,
    });
    await page.reload();
    await page.getByText(before).click();
    const editor = page.getByRole("dialog", { name: "Edit Note" });
    const day = editor.getByRole("spinbutton", { name: /day/i });

    await editor.getByRole("textbox", { name: "Note" }).fill(after);
    // A neighbouring day of the same month, so the calendar draws it. The day segment's
    // aria-valuemax is 31 in every month, so the month's end comes from the date itself.
    const tomorrow = shiftDay(today, 1);
    const sameMonth = tomorrow.slice(0, 7) === today.slice(0, 7);
    const newDay = sameMonth ? tomorrow : shiftDay(today, -1);

    await day.press(sameMonth ? "ArrowUp" : "ArrowDown");
    await expect(day).toHaveAttribute("aria-valuenow", String(Number(newDay.slice(8))));

    await editor.getByRole("button", { name: "Save" }).click();
    await expect(editor).toBeHidden();
    await expect
      .poll(async () => {
        const plans = await queryTrpc<Plan[]>(
          aiStack.baseURL,
          aiStack.ownerCookies,
          "calendar.listItems",
          { startISO: newDay, endISO: newDay }
        );

        return plans.find(ours)?.title;
      })
      .toBe(after);

    await page.reload();
    await expect(page.locator(`[data-day-key="${newDay}"]`).getByText(after)).toBeVisible();
    await expect(page.getByText(before)).toHaveCount(0);
  } finally {
    await context.close();
    await removePlans(aiStack.baseURL, aiStack.ownerCookies, ours);
  }
});

test("a meal planned at other servings keeps them, and opens its recipe at them", async ({
  browser,
  aiStack,
}) => {
  const name = `Servings Stew ${Date.now()}`;
  const recipeId = await seedRecipe(name, [], { servings: 2 });
  const context = await browser.newContext({
    baseURL: aiStack.baseURL,
    storageState: { cookies: aiStack.ownerCookies, origins: [] },
  });
  const page = await context.newPage();
  const planned = async () => {
    const items = await queryTrpc<Array<{ recipeId: string | null; servings: number | null }>>(
      aiStack.baseURL,
      aiStack.ownerCookies,
      "calendar.listItems",
      { startISO: "2000-01-01", endISO: "2999-12-31" }
    );

    return items.find((item) => item.recipeId === recipeId)?.servings;
  };
  const today = new Date().toLocaleDateString("en-CA");

  try {
    await removePlans(
      aiStack.baseURL,
      aiStack.ownerCookies,
      (plan) => plan.date === today && plan.slot === "Dinner"
    );
    await page.goto("/");
    await page.getByRole("button", { name: "Add Recipe Dinner" }).click();

    const panel = page.getByRole("dialog").first();

    await panel.getByRole("textbox").fill(name);
    // Its own row: the list may not have narrowed yet, and the search is offered as a note too.
    const row = panel.locator("[data-index]").filter({ hasText: name });

    await row.getByRole("button", { name: "Servings: 2" }).click();
    await page.getByRole("button", { name: "More servings" }).click();
    await page.keyboard.press("Escape");
    await row.getByRole("button", { name }).click();

    // Groceries after planning start at the meal's servings.
    const groceries = page.getByRole("dialog", { name: "Add to Groceries" });

    await expect(groceries.getByText("3", { exact: true })).toBeVisible();
    await groceries.getByRole("button", { name: "Close panel" }).click();
    await expect.poll(planned).toBe(3);

    await visitCalendar(page);
    await page.getByText(name).first().click();
    const editor = page.getByRole("dialog", { name: "Edit Planned Recipe" });

    await editor.getByRole("button", { name: "More servings" }).click();
    await editor.getByRole("button", { name: "Save" }).click();
    await expect(editor).toBeHidden();
    await expect.poll(planned).toBe(4);

    await page.getByText(name).first().click();
    await editor.getByRole("link").click();
    await page.waitForURL(/servings=4/);
    await expect(page.getByRole("definition").filter({ hasText: /^4$/ })).toBeVisible();

    // The recipe itself is not written.
    const recipe = await queryTrpc<{ servings: number }>(
      aiStack.baseURL,
      aiStack.ownerCookies,
      "recipes.get",
      { id: recipeId }
    );

    expect(recipe.servings).toBe(2);
  } finally {
    await context.close();
    await removePlans(aiStack.baseURL, aiStack.ownerCookies, (plan) => plan.recipeId === recipeId);
  }
});

test("a random recipe's toast changes the meal's servings in a popover over the groceries panel", async ({
  browser,
  aiStack,
}) => {
  const recipeId = await seedRecipe(`Random Stew ${Date.now()}`, [], { servings: 2 });
  const context = await browser.newContext({
    baseURL: aiStack.baseURL,
    storageState: { cookies: aiStack.ownerCookies, origins: [] },
    viewport: { width: 1280, height: 900 },
  });
  const page = await context.newPage();
  const today = new Date().toLocaleDateString("en-CA");
  const todaysDinner = (plan: Plan) => plan.date === today && plan.slot === "Dinner";
  const planned = async () => {
    const plans = await queryTrpc<Array<Plan & { servings: number | null }>>(
      aiStack.baseURL,
      aiStack.ownerCookies,
      "calendar.listItems",
      { startISO: today, endISO: today }
    );

    return plans.find(todaysDinner)?.servings;
  };

  try {
    await removePlans(aiStack.baseURL, aiStack.ownerCookies, todaysDinner);
    await page.goto("/");
    await page.getByRole("button", { name: "Add Recipe Dinner" }).click();
    await page.getByRole("button", { name: "Random Recipe" }).click();

    // The open panel hides the toast from roles, so it is found by its markup.
    const chip = page.locator("[data-action-toast] button");
    const popover = page.locator(".popover");

    await chip.click();
    await expect.poll(planned).toEqual(expect.any(Number));
    const servings = (await planned())!;

    await popover.locator('[aria-label="More servings"]').click();
    await expect(popover).toBeInViewport();

    // Saved once, as the popover closes; the toast stays for another change.
    await page.keyboard.press("Escape");
    await expect(popover).toHaveCount(0);
    await expect(chip).toBeVisible();
    await expect.poll(planned).toBe(servings + 1);
  } finally {
    await context.close();
    await removePlans(
      aiStack.baseURL,
      aiStack.ownerCookies,
      (plan) => todaysDinner(plan) || plan.recipeId === recipeId
    );
  }
});
