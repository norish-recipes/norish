/** Your usuals: Add with an empty field offers what is often written, and one tap adds it. */
import { openGroceries, rowFor } from "../harness/groceries";
import { callTrpc } from "../harness/trpc";
import { expect, test } from "./fixture";

test("a tap on a usual adds it, in the row and in the list of all of them", async ({
  browser,
  aiStack,
}) => {
  const stamp = Date.now();
  const first = `oat drink ${stamp}`;
  const second = `rye crisps ${stamp}`;
  // Ticked lines: written often, and not on the list. Far more often than other specs write.
  await callTrpc(
    aiStack.baseURL,
    aiStack.ownerCookies,
    "groceries.create",
    [first, second].flatMap((name, at) =>
      Array.from({ length: 40 - at * 5 }, () => ({
        name,
        amount: null,
        unit: null,
        isDone: true,
      }))
    )
  );
  const context = await browser.newContext({
    baseURL: aiStack.baseURL,
    storageState: { cookies: aiStack.ownerCookies, origins: [] },
  });

  try {
    const page = await context.newPage();

    await openGroceries(page);
    await page.getByRole("button", { name: "Add Item" }).click();
    const panel = page.getByRole("dialog", { name: "Add Grocery" });
    const chip = panel.getByRole("button", { name: `Add ${first}` });
    const field = panel.getByPlaceholder("e.g., 2 lbs chicken breast");

    await expect(chip).toBeVisible();
    // Typing gives the row's place back to the repeat button.
    await field.fill("mi");
    await expect(chip).toBeHidden();
    await expect(panel.getByRole("button", { name: "Configure recurrence" })).toBeVisible();
    await field.fill("");

    await chip.click();
    await expect(chip).toBeHidden();
    await expect(rowFor(page, first)).toBeVisible();

    const height = (await panel.boundingBox())!.height;

    await panel.getByRole("button", { name: "All your usuals" }).click();
    const list = page.getByRole("dialog", { name: "Your usuals" });
    const row = list.getByRole("listitem").filter({ hasText: second });

    await expect.poll(async () => (await list.boundingBox())!.height).toBe(height);
    await list.getByRole("button", { name: `Add ${second}` }).click();
    await expect(row).toContainText("In groceries");
    await expect(rowFor(page, second)).toBeVisible();
  } finally {
    await context.close();
  }
});
