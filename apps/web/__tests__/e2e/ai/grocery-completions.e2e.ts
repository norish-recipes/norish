/**
 * Completions in the add-grocery panel: a name cleared from the list is still offered, the forward
 * arrow takes the ghost text, and Enter adds what the field holds.
 */
import type { Page } from "@playwright/test";

import { closePanel, openGroceries, rowFor } from "../harness/groceries";
import { expect, test } from "./fixture";
import { createPlainStore } from "./grocery-aisles-support";

const STORE = "Aanvullingen";
const SHOTS = process.env.GROCERY_COMPLETIONS_SHOTS;

function storeBlock(page: Page) {
  return page
    .locator("[data-store-id]")
    .filter({ has: page.locator("[data-store-drop-target]").filter({ hasText: STORE }) })
    .last();
}

/** Tick the row and remove it with its Store's "Delete done", which keeps the name. */
async function clearDone(page: Page, name: string): Promise<void> {
  await rowFor(page, name).locator('[data-slot="checkbox"]').first().click();
  await storeBlock(page).locator("button[aria-haspopup]").last().click();
  await page.getByRole("menuitem", { name: "Delete done" }).click();
  await expect(rowFor(page, name)).toHaveCount(0);
}

/** Open the add panel with this spec's Store picked, so the rows land where `clearDone` looks. */
async function openAddPanel(page: Page): Promise<void> {
  await page.getByRole("button", { name: "Add Item" }).click();
  await page.getByRole("button", { name: /Auto-detect from history/ }).click();
  await page.getByRole("option", { name: STORE }).click();
  await page.getByRole("listbox").waitFor({ state: "detached" });
}

for (const colorScheme of ["light", "dark"] as const) {
  test(`"mi" then → fills "milk" after it was cleared, and Enter adds it (${colorScheme})`, async ({
    browser,
    aiStack,
  }) => {
    await createPlainStore(aiStack, STORE);
    const context = await browser.newContext({
      baseURL: aiStack.baseURL,
      storageState: { cookies: aiStack.ownerCookies, origins: [] },
      viewport: { width: 1280, height: 760 },
      colorScheme,
    });

    try {
      const page = await context.newPage();
      const field = page.getByPlaceholder("e.g., 2 lbs chicken breast");
      const ghost = page.getByTestId("grocery-ghost");

      await openGroceries(page);
      await openAddPanel(page);
      await field.fill("milk");
      await page.getByRole("button", { name: "Add", exact: true }).click();
      await expect(rowFor(page, "milk")).toBeVisible();
      await closePanel(page);
      await clearDone(page, "milk");

      await openAddPanel(page);
      await field.pressSequentially("2 mi");
      await expect(page.getByRole("button", { name: "Fill 2 milk" })).toHaveText("milk");
      await expect(ghost).toHaveText(/^2 milk→$/);
      if (SHOTS) await page.screenshot({ path: `${SHOTS}/t06-${colorScheme}.png` });

      await field.fill("");
      await field.pressSequentially("mi");
      await expect(ghost).toHaveText(/^milk→$/);
      await field.press("ArrowRight");
      await expect(field).toHaveValue("milk");
      await expect(ghost).toBeHidden();
      await field.press("Enter");
      await expect(rowFor(page, "milk")).toBeVisible();
      await expect(field).toHaveValue("");
      await closePanel(page);

      // The next run starts from a list without it.
      await clearDone(page, "milk");
    } finally {
      await context.close();
    }
  });
}
