/**
 * A cookbook's Share Link, end to end: made from the cookbook page, read signed out with the
 * recipes in it now, each recipe opened under the same link, listed by kind and revoked.
 */
import { deleteCookbookByTitle, seedCookbook, seedRecipe } from "./cookbooks-support";
import { expect, test } from "./fixture";

test("a cookbook's link opens signed out, opens its recipes under the same link, and stops once revoked", async ({
  page,
  aiStack,
  browser,
}) => {
  const inside = await seedRecipe("Shared Cookbook Soup");

  await seedRecipe("Unshared Cookbook Salad");
  const cookbookId = await seedCookbook(aiStack, "Shared Weeknights", [inside]);

  await page.goto(`/cookbooks/${cookbookId}`);
  await page.getByRole("button", { name: "Cookbook options" }).click();
  await page.getByRole("menuitem", { name: "Share" }).click();
  await page.getByRole("button", { name: "Create link" }).click();

  const field = page.getByTestId("share-link-url");

  await expect(field).toHaveValue(/\/share\//);
  const url = await field.inputValue();

  // Opened again, the link is a current one: its own link row, never its record id.
  await page.reload();
  await page.getByRole("button", { name: "Cookbook options" }).click();
  await page.getByRole("menuitem", { name: "Share" }).click();
  await expect(page.getByTestId("share-link-current-url")).toHaveValue(url);
  await page.keyboard.press("Escape");

  // A reader with no session.
  const reader = await browser.newContext({ baseURL: aiStack.baseURL });
  const shared = await reader.newPage();
  const refused: string[] = [];

  shared.on("response", (response) => {
    if (response.status() === 401) refused.push(new URL(response.url()).pathname);
  });
  await shared.goto(url);
  await expect(shared.getByRole("heading", { name: "Shared Weeknights" })).toBeVisible();
  const cards = shared.getByTestId("shared-cookbook-recipe");

  await expect(cards).toHaveCount(1);
  await expect(cards).toHaveText(/Shared Cookbook Soup/);

  await cards.click();
  await expect(shared).toHaveURL(new RegExp(`/share/[^/]+/recipes/${inside}$`));
  await expect(shared.getByText("Shared Cookbook Soup").first()).toBeVisible();
  // Signed out, the page offers no action of its own and asks for nothing it would be refused.
  await expect(shared.getByRole("button", { name: /^Save/ })).toHaveCount(0);
  expect(refused).toEqual([]);

  await page.goto("/settings/account");
  const row = page.getByRole("row", { name: /Shared Weeknights/ });

  await expect(row).toContainText("Cookbook");
  await expect(row.getByRole("button", { name: "Open" })).toBeVisible();
  // At phone width the row keeps its actions in view, with no sideways scroll.
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(row.getByRole("button", { name: "Delete link" })).toBeVisible();
  expect(
    await row.evaluate((element) => {
      const frame = element.closest("table")?.parentElement;
      const actions = element.querySelector("td:last-child button:last-child");

      if (!frame || !actions) return "missing";
      const overflow = frame.scrollWidth - frame.clientWidth;
      const clipped =
        actions.getBoundingClientRect().right > frame.getBoundingClientRect().right + 0.5;

      return { overflow, clipped };
    })
  ).toEqual({ overflow: 0, clipped: false });
  await row.getByRole("button", { name: "Revoke link" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Revoke" }).click();
  await expect(row).toContainText("Revoked");

  await shared.reload();
  await expect(shared.getByText("This link no longer works.")).toBeVisible();
  await shared.goto(url);
  await expect(shared.getByText("This link no longer works.")).toBeVisible();
  await reader.close();
});

test("a link just made sits among the current links, runs a day, and deletes at once after a reader opened it", async ({
  page,
  aiStack,
  browser,
}) => {
  const title = `Shared At Once ${Date.now()}`;
  const cookbookId = await seedCookbook(aiStack, title, [await seedRecipe("Shared At Once Soup")]);
  const reader = await browser.newContext({ baseURL: aiStack.baseURL });

  try {
    await page.goto(`/cookbooks/${cookbookId}`);
    await page.getByRole("button", { name: "Cookbook options" }).click();
    await page.getByRole("menuitem", { name: "Share" }).click();
    const panel = page.getByRole("dialog");

    await expect(panel.getByRole("button", { name: "Link expiration" })).toContainText("1 day");
    await panel.getByRole("button", { name: "Create link" }).click();

    // The new link is its row's own field, the one link field in the panel.
    const field = panel.getByTestId("share-link-url");

    await expect(field).toHaveValue(/\/share\//);
    await expect(panel.getByRole("textbox")).toHaveCount(1);
    await expect(panel).not.toContainText("Expires: Never");

    // A reader's visit is no edit: the maker's delete with no refresh still goes through.
    const shared = await reader.newPage();

    await shared.goto(await field.inputValue());
    await expect(shared.getByRole("heading", { name: title })).toBeVisible();
    await panel.getByRole("button", { name: "Delete link" }).click();
    await expect(panel.getByText("No share links yet.")).toBeVisible();
    await expect(page.getByText("Not saved: it changed elsewhere first")).toHaveCount(0);
  } finally {
    await reader.close();
    await deleteCookbookByTitle(aiStack, title);
  }
});
