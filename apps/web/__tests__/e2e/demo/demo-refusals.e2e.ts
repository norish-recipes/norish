/** A Demo Instance refuses its shared member what would lock the next visitor out. */
import { signedInContext, signIn } from "../harness/auth";
import { expect, MEMBER, test } from "./fixture";

test("deleting the shared account is refused with a toast, and the account still signs in", async ({
  browser,
  stack,
}) => {
  const context = await signedInContext(browser, stack.baseURL, MEMBER);
  const page = await context.newPage();

  try {
    await page.goto("/settings/account");
    await page.getByRole("button", { name: "Delete my account" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Delete my account" }).click();

    await expect(page.getByText("Not available in the demo.")).toBeVisible();
    await expect(page).toHaveURL(/\/settings\/account/);
    expect((await signIn(stack.baseURL, MEMBER)).length).toBeGreaterThan(0);
  } finally {
    await context.close();
  }
});

test("a refused name change says so once, with no generic failure beside it", async ({
  browser,
  stack,
}) => {
  const context = await signedInContext(browser, stack.baseURL, MEMBER);
  const page = await context.newPage();

  try {
    await page.goto("/settings/account");
    const nameField = page.getByPlaceholder("Your name");
    const profile = page.locator(".card").filter({ has: nameField });
    const save = profile.getByRole("button", { name: "Save", exact: true });

    await nameField.fill("Someone Else");

    await save.click();

    const refusal = page.getByText("Not available in the demo.");

    await expect(refusal).toBeVisible();
    // The save settled, so every toast its failure raises is already up.
    await expect(save).not.toHaveAttribute("data-pending", "true");
    await expect(refusal).toHaveCount(1);
    await expect(page.getByText("Operation failed")).toHaveCount(0);
  } finally {
    await context.close();
  }
});
