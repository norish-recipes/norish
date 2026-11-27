/**
 * A planned recipe's Share Link, end to end: made from the calendar, read signed out headed by
 * its day and slot, listed by kind, and dead once the planned item is deleted: the open panel
 * closes and the open inventory drops the link as it goes.
 */
import { planForTonight, removePlans } from "../harness/plans";
import { seedRecipe } from "./cookbooks-support";
import { expect, test } from "./fixture";

test("a planned recipe's link opens signed out with its day and slot, and dies with the item", async ({
  page,
  aiStack,
  browser,
}) => {
  const name = `Shared Plan Stew ${Date.now()}`;
  const recipeId = await seedRecipe(name);
  const today = new Date().toLocaleDateString("en-CA");
  const weekday = new Intl.DateTimeFormat("en", { weekday: "long", timeZone: "UTC" }).format(
    new Date(`${today}T00:00:00Z`)
  );
  const reader = await browser.newContext({ baseURL: aiStack.baseURL });

  try {
    await planForTonight(aiStack.baseURL, aiStack.ownerCookies, recipeId);
    await page.goto("/calendar");
    await page.getByText(name).first().click();
    await page.getByRole("dialog").getByRole("button", { name: "Share" }).click();
    await expect(page.getByRole("dialog")).toContainText("Share planned recipe");
    await page.getByRole("button", { name: "Create link" }).click();

    const field = page.getByTestId("share-link-url");

    await expect(field).toHaveValue(/\/share\//);
    const url = await field.inputValue();

    const shared = await reader.newPage();

    await shared.goto(url);
    const heading = shared.getByTestId("shared-planned-for").filter({ visible: true });

    await expect(heading).toHaveText(new RegExp(`^${weekday}\\b.* · Dinner$`));
    await expect(shared.getByText(name).first()).toBeVisible();
    // Signed out, the page offers no action of its own.
    await expect(shared.getByRole("button", { name: /^Add to plan/ })).toHaveCount(0);

    const inventory = await page.context().newPage();

    await inventory.goto("/settings/account");
    const row = inventory.getByRole("row", { name: new RegExp(name) });

    await expect(row).toContainText("Planned recipe");

    await removePlans(aiStack.baseURL, aiStack.ownerCookies, (plan) => plan.recipeId === recipeId);
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(row).toHaveCount(0);
    await shared.reload();
    await expect(shared.getByText("This link no longer works.")).toBeVisible();
  } finally {
    await reader.close();
    await removePlans(aiStack.baseURL, aiStack.ownerCookies, (plan) => plan.recipeId === recipeId);
  }
});
