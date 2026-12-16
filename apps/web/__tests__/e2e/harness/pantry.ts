import type { Locator, Page } from "@playwright/test";
import { expect } from "@playwright/test";

/** The "Add to pantry" panel, opened from the Pantry page. */
export async function openAddToPantry(page: Page): Promise<Locator> {
  await page.getByTestId("add-to-pantry").click();

  const panel = page.getByRole("dialog", { name: "Add to pantry" });

  await expect(panel.getByTestId("pantry-name")).toBeFocused();

  return panel;
}

/** Add a typed text to the Pantry through the panel, which closes on the add. */
export async function addTypedToPantry(page: Page, text: string): Promise<void> {
  const field = (await openAddToPantry(page)).getByTestId("pantry-name");

  await field.fill(text);
  await field.press("Enter");
  await expect(page.getByRole("dialog")).toHaveCount(0);
}

/** Tomorrow where the browser is, at UTC midnight: between local and UTC midnight, now + 1 day is not. */
export function tomorrowHere(): Date {
  const now = new Date();

  return new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate() + 1));
}

/** Type a date into the panel's Expiry date field, as en-US reads it: each full segment moves on. */
export async function typeExpiryDate(panel: Locator, date: Date): Promise<void> {
  await panel.getByRole("spinbutton", { name: /month/i }).click();
  for (const part of [date.getUTCMonth() + 1, date.getUTCDate(), date.getUTCFullYear()])
    await panel.page().keyboard.type(String(part).padStart(2, "0"));
}
