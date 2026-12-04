/** A Demo Instance's login comes prefilled, so a visitor signs in without typing. */
import { expect, test } from "./fixture";

test("sign in on a demo instance without typing anything", async ({ browser, stack }) => {
  const context = await browser.newContext({ baseURL: stack.baseURL });
  const page = await context.newPage();

  try {
    await page.goto("/login");

    await expect(page.getByText("This demo resets every hour.")).toBeVisible();
    await page.getByRole("button", { name: "Sign in", exact: true }).click();

    await expect(page).not.toHaveURL(/\/login/);
  } finally {
    await context.close();
  }
});
