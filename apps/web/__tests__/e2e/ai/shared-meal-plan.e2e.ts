// A meal plan Household Share (ADR-0045): the receiving calendar shows, opens and adds from the
// sharing household's entries, hears its plan change live, and loses them when the share ends.
import { randomUUID } from "node:crypto";
import type { BrowserContext, Page } from "@playwright/test";

import type { SessionCookies } from "../harness/auth";
import type { ThrowawayUser } from "./admin-users-support";
import { closeAndDelete } from "../harness/accounts";
import { signedInContext, signIn } from "../harness/auth";
import { createRecipe } from "../harness/recipes";
import { callTrpc } from "../harness/trpc";
import { signUpThrowawayUser } from "./admin-users-support";
import { expect, test } from "./fixture";

const DEFAULT_POLICY = { view: "everyone", edit: "household", delete: "household" };

type Share = { id: string; version: number };

async function householdNameOf(baseURL: string, cookies: SessionCookies): Promise<string> {
  const { household } = await callTrpc<{ household: { name: string } }>(
    baseURL,
    cookies,
    "households.get"
  );

  return household.name;
}

/** `cookies`' household plans `values` on `day`'s dinner; answers the entry's id. */
async function plan(
  baseURL: string,
  cookies: SessionCookies,
  day: string,
  values: { recipeId: string } | { title: string }
): Promise<string> {
  const { id } = await callTrpc<{ id: string }>(baseURL, cookies, "calendar.createItem", {
    date: day,
    slot: "Dinner",
    itemType: "recipeId" in values ? "recipe" : "note",
    ...values,
  });

  return id;
}

/** A day a few days out, as the calendar's `?day=` names it. */
function dayAhead(days: number): string {
  const now = new Date();
  // The browser's day: between local and UTC midnight, UTC's is another.
  const day = new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate() + days));

  return day.toISOString().slice(0, 10);
}

const entry = (page: Page, id: string) => page.getByTestId(`calendar-entry-${id}`);

/** Whether the day `day` meets the plan toggle's band, and whether every point across the band
 * shows the band itself, so a day scrolled under it is hidden rather than covered in part. */
const band = (page: Page, day: string) =>
  page.evaluate((key) => {
    const strip = document.querySelector("[data-testid=calendar-plan-band]");
    const toggle = strip?.firstElementChild;
    const landed = document.querySelector(`[data-day-key="${key}"]`);

    if (!strip || !toggle) throw new Error("no plan band");
    const b = strip.getBoundingClientRect();
    const d = landed?.getBoundingClientRect();
    // The toggle's row: above it, on a desktop, the bar sits over the band.
    const t = toggle.getBoundingClientRect();
    const y = t.top + t.height / 2;

    return {
      meetsDay: d !== undefined && d.bottom > b.top && d.top < b.bottom,
      solid: [b.left + 4, b.left + b.width / 2, b.right - 4].every((x) =>
        strip.contains(document.elementFromPoint(x, y))
      ),
    };
  }, day);

/** Whether day `day`'s header starts below the plan band, the way a landed day sits. */
const headerBelowBand = (page: Page, day: string) =>
  page.evaluate((key) => {
    const strip = document.querySelector("[data-testid=calendar-plan-band]");
    const landed = document.querySelector(`[data-day-key="${key}"]`);

    return (
      !!strip &&
      !!landed &&
      landed.getBoundingClientRect().top >= strip.getBoundingClientRect().bottom - 1
    );
  }, day);

/** At `width`, landed on `day`, the toggle meets no day; scrolled into the days it keeps a band of
 * its own that hides what passes under it. After a resize, Go to today and `?day=` land clear. */
async function expectToggleClear(page: Page, width: number, day: string, today: string) {
  await page.setViewportSize({ width, height: 844 });
  await page.goto(`/calendar?day=${day}`);
  await expect(page.locator(`[data-day-key="${day}"]`)).toBeVisible();
  await expect.poll(() => band(page, day)).toEqual({ meetsDay: false, solid: true });
  await page.evaluate(() => window.scrollBy(0, 600));
  await expect.poll(async () => (await band(page, day)).solid).toBe(true);

  await page.setViewportSize({ width: width - 20, height: 760 });
  await page.evaluate(() => window.scrollBy(0, 4000));
  await page.getByRole("button", { name: "Go to today" }).click();
  await expect.poll(() => headerBelowBand(page, today)).toBe(true);
  await page.goto(`/calendar?day=${day}`);
  await expect(page.locator(`[data-day-key="${day}"]`)).toBeVisible();
  await expect.poll(() => headerBelowBand(page, day)).toBe(true);
}

/** In the installed app at phone width, the toggle sits one status bar down, at rest and stuck. */
async function expectInsetCountedOnce(page: Page, day: string) {
  const inset = 47;
  const cdp = await page.context().newCDPSession(page);

  await cdp.send("Emulation.setSafeAreaInsetsOverride", { insets: { top: inset } });
  await page.goto(`/calendar?day=${day}`);
  await expect(page.locator(`[data-day-key="${day}"]`)).toBeVisible();
  const toggleTop = (scrollY: number) =>
    page.evaluate((y) => {
      window.scrollTo(0, y);

      return document.querySelector("[data-testid=calendar-plan-toggle]")!.getBoundingClientRect()
        .top;
    }, scrollY);
  // The override reaches the page: the main column pads the status bar.
  const mainPad = await page.evaluate(
    () => getComputedStyle(document.querySelector("main")!).paddingTop
  );

  expect(mainPad).toBe(`${24 + inset}px`);
  const atRest = await toggleTop(0);

  expect(atRest).toBeGreaterThanOrEqual(inset);
  expect(atRest).toBeLessThan(2 * inset);
  await expect.poll(() => toggleTop(800)).toBe(atRest);
  await cdp.send("Emulation.setSafeAreaInsetsOverride", { insets: {} });
  await cdp.detach();
}

test("a shared plan's entry shows in the receiving calendar, opens its recipe, and goes when the share ends", async ({
  browser,
  aiStack,
}) => {
  const tag = randomUUID().slice(0, 8);
  const name = `Planned${tag} Goulash`;
  const note = `Leftovers ${tag}`;
  const day = dayAhead(3);
  const users: ThrowawayUser[] = [];
  const contexts: BrowserContext[] = [];
  const household = async (role: string) => {
    const user = await signUpThrowawayUser(aiStack, {
      email: `plan-${role}-${tag}@norish.test`,
      password: `plan-${role}-${tag}-password`,
      name: `Plan ${role} ${tag}`,
    });

    users.push(user);
    const context = await signedInContext(browser, aiStack.baseURL, user);

    contexts.push(context);

    return { page: await context.newPage(), cookies: await signIn(aiStack.baseURL, user) };
  };

  try {
    await callTrpc(aiStack.baseURL, aiStack.ownerCookies, "admin.updateRecipePermissionPolicy", {
      ...DEFAULT_POLICY,
      view: "household",
    });
    const sharer = await household("sharer");
    const receiver = await household("receiver");
    const sharingName = await householdNameOf(aiStack.baseURL, sharer.cookies);
    const recipeId = await createRecipe(aiStack.baseURL, sharer.cookies, name, ["paprika"]);
    const planned = await plan(aiStack.baseURL, sharer.cookies, day, { recipeId });
    const noted = await plan(aiStack.baseURL, sharer.cookies, day, { title: note });

    // Without a share the calendar has no plan switch and shows only the household's own plan.
    await receiver.page.goto(`/calendar?day=${day}`);
    await expect(receiver.page.locator(`[data-day-key="${day}"]`)).toBeVisible();
    await expect(receiver.page.getByTestId("calendar-plan-all")).toHaveCount(0);

    // The sharing household shares its meal plan only; the receiving admin accepts.
    const { url } = await callTrpc<{ url: string }>(
      aiStack.baseURL,
      sharer.cookies,
      "householdShares.create",
      { recipes: false, mealPlan: true, expiresIn: "1week" }
    );

    await callTrpc(aiStack.baseURL, receiver.cookies, "householdShares.accept", {
      token: url.split("/").at(-1),
    });
    const {
      given: [share],
    } = await callTrpc<{ given: Share[] }>(aiStack.baseURL, sharer.cookies, "householdShares.list");

    // The switch arrives live; the own plan is still shown until another is chosen.
    await expect(receiver.page.getByTestId("calendar-plan-all")).toBeVisible();
    await expect(entry(receiver.page, planned)).toHaveCount(0);

    // Their plan alone: their entries, nothing to add.
    await receiver.page.getByTestId("calendar-plan-household").click();
    await expect(entry(receiver.page, planned)).toContainText(name);
    await expect(entry(receiver.page, noted)).toContainText(note);
    await expect(receiver.page.getByRole("button", { name: "Add item" })).toHaveCount(0);

    // Both plans: their entries in the household's days, marked with their name.
    await receiver.page.getByTestId("calendar-plan-all").click();
    await expect(
      entry(receiver.page, planned).getByRole("img", { name: `Shared by ${sharingName}` })
    ).toBeVisible();
    await expect(receiver.page.getByRole("button", { name: "Add item" }).first()).toBeVisible();

    // The toggle sits in the page's header, over no day, on a desktop and on a phone.
    await expectToggleClear(receiver.page, 1280, day, dayAhead(0));
    await expectToggleClear(receiver.page, 390, day, dayAhead(0));
    await expectInsetCountedOnce(receiver.page, day);
    await receiver.page.setViewportSize({ width: 1280, height: 720 });
    await receiver.page.goto(`/calendar?day=${day}`);
    await receiver.page.getByTestId("calendar-plan-all").click();
    await expect(entry(receiver.page, planned)).toBeVisible();

    // The sharing household plans again: it reaches the receiving calendar live.
    const later = await plan(aiStack.baseURL, sharer.cookies, day, { title: `Soup ${tag}` });

    await expect(entry(receiver.page, later)).toContainText(`Soup ${tag}`);

    // Its planned recipe opens read-only, though no recipe is shared; Plan from the entry.
    await entry(receiver.page, planned).click();
    await expect(receiver.page).toHaveURL(new RegExp(`/recipes/${recipeId}\\?entry=${planned}`));
    await expect(receiver.page.getByRole("heading", { name }).first()).toBeVisible();
    await expect(receiver.page.getByRole("button", { name: "Add to favorites" })).toHaveCount(0);
    await expect(receiver.page.getByRole("button", { name: "Save", exact: true })).toBeVisible();

    // From their plan alone, by keyboard: the entry names whose plan it is from.
    await receiver.page.goBack();
    await receiver.page.getByTestId("calendar-plan-household").click();
    const opener = receiver.page.getByRole("button", { name: `${name}, Shared by ${sharingName}` });

    await opener.focus();
    await receiver.page.keyboard.press("Enter");
    await expect(receiver.page).toHaveURL(new RegExp(`/recipes/${recipeId}\\?entry=${planned}`));
    // Not a Library recipe: the way back is plain Back.
    await expect(receiver.page.getByRole("link", { name: "Back", exact: true })).toBeVisible();
    await receiver.page.getByRole("button", { name: "Plan", exact: true }).click();
    await receiver.page.getByRole("button", { name: "Open plan" }).click();
    await expect(receiver.page).toHaveURL(new RegExp(`/calendar\\?day=${day}`));

    // Open plan lands on the household's own plan, which shows the new entry.
    await expect(receiver.page.getByTestId("calendar-plan-own")).toHaveAttribute(
      "data-selected",
      "true"
    );
    await expect(receiver.page.locator(`[data-day-key="${day}"]`).getByText(name)).toHaveCount(1);

    // In both plans the household's entry and the one it came from show as one.
    await receiver.page.getByTestId("calendar-plan-all").click();
    const day$ = receiver.page.locator(`[data-day-key="${day}"]`);

    await expect(day$.getByText(`You and ${sharingName}`)).toBeVisible();
    await expect(day$.getByText(name)).toHaveCount(1);
    await expect(entry(receiver.page, planned)).toHaveCount(0);

    // The sharing household removes the entry while the share stays: its recipe's page goes live.
    await receiver.page.goto(`/recipes/${recipeId}?entry=${planned}`);
    await expect(receiver.page.getByRole("heading", { name }).first()).toBeVisible();
    await callTrpc(aiStack.baseURL, sharer.cookies, "calendar.deleteItem", {
      itemId: planned,
      version: 1,
    });
    await expect(receiver.page.getByText("Recipe Not Found")).toBeVisible();
    await receiver.page.goto(`/calendar?day=${day}`);
    await receiver.page.getByTestId("calendar-plan-all").click();
    await expect(entry(receiver.page, noted)).toContainText(note);

    // The sharing admin ends the share: its entries and the switch leave live; the own entry stays.
    await callTrpc(aiStack.baseURL, sharer.cookies, "householdShares.end", {
      id: share!.id,
      version: share!.version,
    });
    await expect(entry(receiver.page, noted)).toHaveCount(0);
    await expect(entry(receiver.page, later)).toHaveCount(0);
    await expect(receiver.page.getByTestId("calendar-plan-all")).toHaveCount(0);
    await expect(day$.getByText(name)).toHaveCount(1);
    await expect(day$.getByText(`You and ${sharingName}`)).toHaveCount(0);

    // Its recipe no longer opens.
    await receiver.page.goto(`/recipes/${recipeId}`);
    await expect(receiver.page.getByText("Recipe Not Found")).toBeVisible();
  } finally {
    await callTrpc(
      aiStack.baseURL,
      aiStack.ownerCookies,
      "admin.updateRecipePermissionPolicy",
      DEFAULT_POLICY
    );
    await closeAndDelete(contexts, users);
  }
});
