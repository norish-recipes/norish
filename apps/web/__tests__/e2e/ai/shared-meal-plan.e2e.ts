// A meal plan Household Share under the Household policy (ADR-0045): the receiving calendar
// switches to both plans and finds the sharing household's entries marked with its name, opens a
// planned recipe read-only and adds it to its own plan, hears the sharing plan change live, and
// loses the shared entries, and the switch, the moment the share ends.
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
  const day = new Date();

  day.setUTCDate(day.getUTCDate() + days);

  return day.toISOString().slice(0, 10);
}

const entry = (page: Page, id: string) => page.getByTestId(`calendar-entry-${id}`);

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

    // The sharing household plans again: it reaches the receiving calendar live.
    const later = await plan(aiStack.baseURL, sharer.cookies, day, { title: `Soup ${tag}` });

    await expect(entry(receiver.page, later)).toContainText(`Soup ${tag}`);

    // Its planned recipe opens read-only, though no recipe is shared; Add to plan from the entry.
    await entry(receiver.page, planned).click();
    await expect(receiver.page).toHaveURL(new RegExp(`/recipes/${recipeId}\\?entry=${planned}`));
    await expect(receiver.page.getByRole("heading", { name }).first()).toBeVisible();
    await expect(receiver.page.getByRole("button", { name: "Add to favorites" })).toHaveCount(0);
    await expect(receiver.page.getByRole("button", { name: "Save", exact: true })).toBeVisible();
    await receiver.page.getByRole("button", { name: "Add to plan" }).click();
    await receiver.page.getByRole("button", { name: "Open plan" }).click();
    await expect(receiver.page).toHaveURL(new RegExp(`/calendar\\?day=${day}`));

    // In both plans the household's entry and the one it came from show as one.
    await receiver.page.getByTestId("calendar-plan-all").click();
    const day$ = receiver.page.locator(`[data-day-key="${day}"]`);

    await expect(day$.getByText(`You and ${sharingName}`)).toBeVisible();
    await expect(day$.getByText(name)).toHaveCount(1);
    await expect(entry(receiver.page, planned)).toHaveCount(0);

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
