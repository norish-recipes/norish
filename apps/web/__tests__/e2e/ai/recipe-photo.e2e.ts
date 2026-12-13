// The controls over the recipe photo answer for themselves, and the photo for a double tap.
import path from "node:path";
import type { Page } from "@playwright/test";

import { seedRecipe } from "./cookbooks-support";
import { expect, test } from "./fixture";
import { seedRecipePhoto } from "./image-generation-support";

const NAME = "Photo Stew";
const PHOTO = path.join(import.meta.dirname, "fixtures", "supplied-photo.jpg");

let recipeId: string;

test.beforeAll(async ({ aiStack }) => {
  recipeId = await seedRecipe(NAME);
  await seedRecipePhoto({
    stack: aiStack,
    recipeName: NAME,
    uploadsDir: aiStack.server.uploadsDir,
    photoPath: PHOTO,
    dishColor: "#8a4b2a",
  });
});

const favourite = (page: Page, name: string) => page.getByRole("button", { name, exact: true });

for (const [device, viewport] of [
  ["desktop", { width: 1280, height: 900 }],
  ["phone", { width: 390, height: 844 }],
] as const) {
  test(`the photo's controls on a ${device} take their own keys and clicks`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await page.goto(`/recipes/${recipeId}`);

    await page.getByRole("button", { name: "Actions" }).click();
    await page.getByRole("menuitem", { name: "Cookbooks" }).click();
    const title = page.getByRole("dialog").getByRole("textbox");

    await title.click();
    await page.keyboard.type("a b");
    await expect(title).toHaveValue("a b");
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toHaveCount(0);

    await page.getByRole("button", { name: "Actions" }).dblclick();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("menu")).toHaveCount(0);
    await expect(favourite(page, "Add to favorites")).toBeVisible();

    // On, then off again: the heart's own two presses, and none of the photo's.
    await favourite(page, "Add to favorites").click();
    await favourite(page, "Remove from favorites").click();
    await expect(favourite(page, "Add to favorites")).toBeVisible();

    await page.getByRole("button", { name: "Recipe image" }).dblclick();
    await expect(favourite(page, "Remove from favorites")).toBeVisible();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await favourite(page, "Remove from favorites").click();

    await page.getByRole("button", { name: "Recipe image" }).click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toHaveCount(0);

    await page.getByRole("link", { name: "Back to library" }).press("Enter");
    await expect(page).toHaveURL(/\/$/);
  });
}
