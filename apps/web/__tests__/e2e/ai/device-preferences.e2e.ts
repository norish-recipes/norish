/**
 * Changing Device Preferences from Settings.
 *
 * Writes go out one at a time. Each one is held on the wire until the test
 * lets it go, so the queue the reader builds by clicking quickly is the same
 * on every run.
 */
import type { Page, Route } from "@playwright/test";

import { clearDevicePreferences, readDevicePreferences } from "../harness/device-preferences";
import { createRecipe } from "../harness/recipes";
import { expect, test } from "./fixture";

test.beforeEach(async () => {
  await clearDevicePreferences();
});

// The owner is shared by every spec: a section left hidden would be missing from the next one.
test.afterEach(async () => {
  await clearDevicePreferences();
});

test("quick Hidden Items changes all land, and none drops out while the next is queued", async ({
  aiStack,
  page,
}) => {
  const held: Route[] = [];

  await page.route("**/api/trpc/user.setDevicePreferences*", (route) => {
    held.push(route);
  });
  await page.goto("/settings/account");

  await page.getByRole("button", { name: /Hidden items/ }).click();
  const option = (name: string) => page.getByRole("option", { name, exact: true });

  await option("Ratings").click();
  await expect.poll(() => held.length).toBe(1);
  // Queued behind the first: it goes out only once that one has landed.
  await option("Nutrition").click();
  await expect(option("Nutrition")).toHaveAttribute("aria-selected", "true");

  await held[0]!.continue();
  await expect.poll(() => held.length).toBe(2);
  // The first write has landed and the second is on the wire: the server
  // knows only Ratings, but Nutrition is still what the reader chose.
  await expect(option("Nutrition")).toHaveAttribute("aria-selected", "true");

  await option("Notes").click();
  await held[1]!.continue();
  await expect.poll(() => held.length).toBe(3);
  await held[2]!.continue();

  await expect
    .poll(async () => {
      const stored = await readDevicePreferences(aiStack.baseURL, aiStack.ownerCookies);

      return [...((stored.desktop as { hiddenItems?: string[] })?.hiddenItems ?? [])].sort((a, b) =>
        a.localeCompare(b)
      );
    })
    .toEqual(["notes", "nutrition", "rating"]);
});

/** Flips one Hidden Item in Preferences and waits for the write to land. */
async function toggleHidden(page: Page, name: string) {
  await page.goto("/settings/account");
  await page.getByRole("button", { name: /Hidden items/ }).click();
  const saved = page.waitForResponse((response) =>
    response.url().includes("user.setDevicePreferences")
  );

  await page.getByRole("option", { name, exact: true }).click();
  expect((await saved).ok()).toBe(true);
}

test("Preferences takes the Nutrition card out of a recipe's Info tab, and puts it back", async ({
  aiStack,
  page,
}) => {
  const id = await createRecipe(
    aiStack.baseURL,
    aiStack.ownerCookies,
    "Hidden Nutrition Stew",
    ["lentils"],
    // With a step there is a switch to Info; a lone tab draws none.
    {
      calories: 640,
      url: "https://example.com/hidden-nutrition",
      steps: [{ step: "Stir.", order: 0, systemUsed: "metric" }],
    }
  );
  const nutrition = page.getByRole("heading", { name: "Nutrition", exact: true });
  const openInfo = async () => {
    await page.goto(`/recipes/${id}`);
    await page.getByRole("tab", { name: "Info", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Source", exact: true })).toBeVisible();
  };

  await toggleHidden(page, "Nutrition");
  await openInfo();
  await expect(nutrition).toHaveCount(0);

  await toggleHidden(page, "Nutrition");
  await openInfo();
  await expect(nutrition).toBeVisible();
});
