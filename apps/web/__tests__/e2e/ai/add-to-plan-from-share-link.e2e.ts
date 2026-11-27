/**
 * Add to plan, end to end: a reader signed in from another household adds a shared planned
 * recipe, then the same link opens their calendar on that day, with the recipe in that slot.
 */
import { dateKey, parseDateKey } from "@norish/shared/lib/helpers";

import type { Plan } from "../harness/plans";
import { signedInContext, signIn } from "../harness/auth";
import { removePlans } from "../harness/plans";
import { readRecipe } from "../harness/recipes";
import { callTrpc, queryTrpc } from "../harness/trpc";
import { seedRecipe } from "./cookbooks-support";
import { expect, MEMBER, test } from "./fixture";

test("another household adds a shared planned recipe and finds it on that day and slot", async ({
  page,
  aiStack,
  browser,
}) => {
  const name = `Planned Share Curry ${Date.now()}`;
  const recipeId = await seedRecipe(name);
  // Well past the calendar's opening weeks, so only Open plan's day brings it into view.
  const day = new Date(parseDateKey(new Date().toLocaleDateString("en-CA")));

  day.setDate(day.getDate() + 40);
  const date = dateKey(day);
  const fromSource = (plan: Plan) => plan.date === date && plan.slot === "Lunch";
  const readerCookies = await signIn(aiStack.baseURL, MEMBER);
  const reader = await signedInContext(browser, aiStack.baseURL, MEMBER);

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

    // The sharing household gets no button of its own.
    await page.goto(url);
    await expect(page.getByText(name).first()).toBeVisible();
    await expect(page.getByRole("button", { name: "Add to plan" })).toHaveCount(0);

    const shared = await reader.newPage();

    await shared.goto(url);
    await shared.getByRole("button", { name: "Add to plan" }).click();
    const open = shared.getByRole("button", { name: "Open plan" });

    await expect(open).toBeVisible();
    await shared.reload();
    await expect(open).toBeVisible();
    await expect(shared.getByRole("button", { name: "Add to plan" })).toHaveCount(0);

    const plans = await queryTrpc<Plan[]>(aiStack.baseURL, readerCookies, "calendar.listItems", {
      startISO: date,
      endISO: date,
    });

    expect(plans.filter(fromSource)).toHaveLength(1);

    await open.click();
    await expect(shared).toHaveURL(new RegExp(`/calendar\\?day=${date}$`));
    await expect(shared.getByText(name).first()).toBeInViewport();
  } finally {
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
