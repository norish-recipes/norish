/**
 * The user menu's language list and a recipe's actions menu, on a phone and on a desktop: the
 * whole list stays on screen, and one that has to scroll shows its scrollbar.
 */
import type { Locator, Page } from "@playwright/test";

import { seedRecipe } from "./cookbooks-support";
import { expect, test } from "./fixture";

const VIEWPORTS = [
  { name: "phone", viewport: { width: 390, height: 844 } },
  { name: "desktop", viewport: { width: 1280, height: 720 } },
];

/** The popover around a menu scrolls it, so that is what has to fit, once its animation is done. */
async function expectOnScreen(page: Page, menu: Locator): Promise<void> {
  const { width, height } = page.viewportSize()!;
  const popover = page.locator('[data-slot="dropdown-popover"]').filter({ has: menu }).last();

  await expect
    .poll(async () => {
      const box = await popover.boundingBox();

      return (
        box !== null &&
        box.x >= 0 &&
        box.y >= 0 &&
        box.x + box.width <= width &&
        box.y + box.height <= height
      );
    })
    .toBe(true);
}

for (const { name, viewport } of VIEWPORTS) {
  test.describe(name, () => {
    test("the language row opens the languages, and choosing one changes the page", async ({
      page,
    }) => {
      await page.setViewportSize(viewport);
      await page.goto("/");

      const choose = async (row: string, current: string, language: string) => {
        await page
          .getByRole("button", { name: "Open user menu" })
          .filter({ visible: true })
          .click();
        await expectOnScreen(page, page.getByRole("menu", { name: "User menu" }));
        await page.getByRole("menuitem", { name: row }).click();
        await expect(page.getByRole("menuitemradio", { name: current })).toBeChecked();
        await expectOnScreen(page, page.getByRole("menu", { name: row }));
        await page.getByRole("menuitemradio", { name: language, exact: true }).click();
      };

      await choose("Language", "English", "Nederlands");
      await expect(page.locator("html")).toHaveAttribute("lang", "nl");
      await choose("Taal", "Nederlands", "English");
      await expect(page.locator("html")).toHaveAttribute("lang", "en");
    });

    test("the recipe actions scroll with a visible scrollbar, down to Delete", async ({ page }) => {
      const recipeId = await seedRecipe(`Menu recipe ${name}`, ["100 g flour"]);

      await page.setViewportSize(viewport);
      await page.goto(`/recipes/${recipeId}`);
      await page.getByRole("button", { name: "Actions" }).filter({ visible: true }).click();
      const menu = page.getByRole("menu", { name: "Actions" });

      await expectOnScreen(page, menu);
      expect(
        await menu.evaluate((element) => ({
          scrolls: element.scrollHeight > element.clientHeight,
          scrollbar: getComputedStyle(element).scrollbarWidth,
        }))
      ).toEqual({ scrolls: true, scrollbar: "thin" });

      const remove = menu.getByRole("menuitem", { name: /^Delete/ });

      await page.keyboard.press("End");
      await expect(remove).toBeInViewport({ ratio: 1 });
    });
  });
}
