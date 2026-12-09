/**
 * Save and Plan, end to end: a reader signed in from another household saves a shared planned
 * recipe alone, then plans it, and the same link opens their calendar on that day and slot.
 */
import { dateKey, parseDateKey } from "@norish/shared/lib/helpers";

import type { Plan } from "../harness/plans";
import { signedInContext, signIn } from "../harness/auth";
import { DESKTOP_USER_AGENT, IPHONE_USER_AGENT } from "../harness/device-preferences";
import { removePlans } from "../harness/plans";
import { readRecipe } from "../harness/recipes";
import { callTrpc, queryTrpc } from "../harness/trpc";
import { seedRecipe } from "./cookbooks-support";
import { expect, MEMBER, test } from "./fixture";

const DEFAULT_POLICY = { view: "everyone", edit: "household", delete: "household" };

test("another household saves a shared planned recipe, plans it and finds it on that day and slot", async ({
  page,
  aiStack,
  browser,
}) => {
  const name = `Planned Share Curry ${Date.now()}`;
  // A page draws no Steps card for a recipe without steps, and the buttons line up with that card.
  const recipeId = await seedRecipe(name, [], {
    steps: [{ step: "Simmer.", order: 0, systemUsed: "metric" }],
  });
  // Well past the calendar's opening weeks, so only Open plan's day brings it into view.
  const day = new Date(parseDateKey(new Date().toLocaleDateString("en-CA")));

  day.setDate(day.getDate() + 40);
  const date = dateKey(day);
  const fromSource = (plan: Plan) => plan.date === date && plan.slot === "Lunch";
  const readerCookies = await signIn(aiStack.baseURL, MEMBER);
  const reader = await signedInContext(browser, aiStack.baseURL, MEMBER);

  // Only a reader who may not use the original saves a copy of it.
  await callTrpc(aiStack.baseURL, aiStack.ownerCookies, "admin.updateRecipePermissionPolicy", {
    ...DEFAULT_POLICY,
    view: "household",
  });

  try {
    const { id: itemId } = await callTrpc<{ id: string }>(
      aiStack.baseURL,
      aiStack.ownerCookies,
      "calendar.createItem",
      { date, slot: "Lunch", itemType: "recipe", recipeId }
    );
    const { url } = await callTrpc<{ url: string }>(
      aiStack.baseURL,
      aiStack.ownerCookies,
      "shareLinks.create",
      { target: { kind: "plannedRecipe", id: itemId }, expiresIn: "forever" }
    );

    const planButton = (on: typeof page) => on.getByRole("button", { name: "Plan", exact: true });
    const saveButton = (on: typeof page) => on.getByRole("button", { name: "Save", exact: true });

    // The sharing household gets no button of its own.
    await page.goto(url);
    await expect(page.getByText(name).first()).toBeVisible();
    await expect(planButton(page)).toHaveCount(0);
    await expect(saveButton(page)).toHaveCount(0);

    const shared = await reader.newPage();

    await shared.goto(url);
    // On a desktop the buttons end where the page's content column ends, not at the far left.
    const column = await shared
      .getByRole("heading", { name: "Steps" })
      .filter({ visible: true })
      .evaluate((heading) => heading.closest('[data-slot="card"]')?.getBoundingClientRect().right);
    const planEnd = await planButton(shared).evaluate((pill) => pill.getBoundingClientRect().right);

    expect(column).toBeDefined();
    expect(Math.abs(planEnd - (column ?? 0))).toBeLessThan(2);

    // Save keeps the recipe alone: an Open copy, and nothing on the plan yet.
    await saveButton(shared).click();
    const openCopy = shared.getByRole("button", { name: "Open copy" });

    await expect(openCopy).toBeVisible();
    await expect(planButton(shared)).toBeVisible();
    expect(
      (
        await queryTrpc<Plan[]>(aiStack.baseURL, readerCookies, "calendar.listItems", {
          startISO: date,
          endISO: date,
        })
      ).filter(fromSource)
    ).toHaveLength(0);

    // Plan saves and plans; the copy Save made is the one it plans.
    await planButton(shared).click();
    const open = shared.getByRole("button", { name: "Open plan" });

    await expect(open).toBeVisible();
    await shared.reload();
    await expect(open).toBeVisible();
    await expect(openCopy).toBeVisible();
    await expect(planButton(shared)).toHaveCount(0);

    const plans = await queryTrpc<Plan[]>(aiStack.baseURL, readerCookies, "calendar.listItems", {
      startISO: date,
      endISO: date,
    });

    expect(plans.filter(fromSource)).toHaveLength(1);
    const copyId = plans.find(fromSource)?.recipeId;

    expect(copyId).not.toBe(recipeId);
    await openCopy.click();
    await expect(shared).toHaveURL(new RegExp(`/recipes/${copyId}$`));
    await shared.goBack();

    await open.click();
    await expect(shared).toHaveURL(new RegExp(`/calendar\\?day=${date}$`));
    await expect(shared.getByText(name).first()).toBeInViewport();

    // A full load opens on the planned day from the document's own data, never showing today first.
    const today = new Date().toLocaleDateString("en-CA");

    for (const [width, userAgent] of [
      [1280, DESKTOP_USER_AGENT],
      [390, IPHONE_USER_AGENT],
    ] as const) {
      const device = await signedInContext(browser, aiStack.baseURL, MEMBER, {
        viewport: { width, height: 844 },
        userAgent,
        serviceWorkers: "block",
      });

      try {
        const calendar = await device.newPage();

        // Held, so only the document's seed can draw the planned day.
        await calendar.route(/calendar\.listItems/, () => {});
        await calendar.addInitScript((todayKey) => {
          const seen = window as unknown as { __sawToday: boolean };
          const watch = () => {
            const rect = document
              .querySelector(`[data-day-key="${todayKey}"]`)
              ?.getBoundingClientRect();

            if (rect && rect.bottom > 0 && rect.top < window.innerHeight) seen.__sawToday = true;
            requestAnimationFrame(watch);
          };

          seen.__sawToday = false;
          requestAnimationFrame(watch);
        }, today);
        await calendar.goto(`/calendar?day=${date}`);
        await expect(calendar.getByText(name).first()).toBeInViewport();
        expect(
          await calendar.evaluate(() => (window as unknown as { __sawToday: boolean }).__sawToday),
          `today at ${width}px`
        ).toBe(false);
      } finally {
        await device.close();
      }
    }
  } finally {
    await callTrpc(
      aiStack.baseURL,
      aiStack.ownerCookies,
      "admin.updateRecipePermissionPolicy",
      DEFAULT_POLICY
    );
    await reader.close();
    const plans = await queryTrpc<Plan[]>(aiStack.baseURL, readerCookies, "calendar.listItems", {
      startISO: date,
      endISO: date,
    });

    await removePlans(aiStack.baseURL, readerCookies, fromSource);
    // The reader's household planned its own copy of the recipe: remove that too.
    for (const plan of plans.filter(fromSource)) {
      const copy = plan.recipeId
        ? await readRecipe(aiStack.baseURL, readerCookies, plan.recipeId)
        : null;

      if (copy && plan.recipeId !== recipeId) {
        await callTrpc(aiStack.baseURL, readerCookies, "recipes.delete", {
          recipes: [{ id: plan.recipeId, version: copy.version }],
        });
      }
    }
    await removePlans(aiStack.baseURL, aiStack.ownerCookies, fromSource);
  }
});

test("a calendar on a far day goes back to today and follows each day it is sent to", async ({
  page,
}) => {
  const today = new Date().toLocaleDateString("en-CA");
  const after = (days: number) => {
    const day = parseDateKey(today);

    day.setDate(day.getDate() + days);

    return dateKey(day);
  };
  // A year ahead, then twelve days on: in that day's range, out of view from it.
  const [first, second] = [after(365), after(377)];
  const dayCard = (key: string) => page.locator(`[data-day-key="${key}"]`);
  const push = (href: string) =>
    page.evaluate((to) => {
      (
        window as unknown as { next: { router: { push: (href: string) => void } } }
      ).next.router.push(to);
    }, href);

  await page.goto(`/calendar?day=${first}`);
  await expect(dayCard(first)).toBeInViewport();
  await expect(dayCard(today)).toHaveCount(0);

  await page.getByRole("button", { name: "Go to today" }).click();
  await expect(page).toHaveURL(/\/calendar$/);
  await expect(dayCard(today)).toBeInViewport();

  await page.goBack();
  await expect(page).toHaveURL(new RegExp(`/calendar\\?day=${first}$`));
  await expect(dayCard(first)).toBeInViewport();

  await push(`/calendar?day=${second}`);
  await expect(page).toHaveURL(new RegExp(`/calendar\\?day=${second}$`));
  await expect(dayCard(second)).toBeInViewport();

  await page.goBack();
  await expect(page).toHaveURL(new RegExp(`/calendar\\?day=${first}$`));
  await expect(dayCard(first)).toBeInViewport();
});
