/**
 * Completions in the Library search: ghost text that → accepts, and buttons that fill the field,
 * in a real browser against the production-like stack.
 */
import { signedInContext } from "../harness/auth";
import { seedRecipe } from "./cookbooks-support";
import { expect, OWNER, test } from "./fixture";

const TITLE = "Chicken tikka masala";
const SHOTS = process.env.SEARCH_COMPLETIONS_SHOTS;

for (const colorScheme of ["light", "dark"] as const) {
  test(`"tik" then → fills the title and searches for it (${colorScheme})`, async ({
    browser,
    aiStack,
  }) => {
    await seedRecipe(TITLE);
    const context = await signedInContext(browser, aiStack.baseURL, OWNER, {
      viewport: { width: 1280, height: 760 },
      colorScheme,
    });
    const page = await context.newPage();

    await page.goto(`${aiStack.baseURL}/`);
    const field = page.locator("#search-input");

    await field.click();
    await field.pressSequentially("tik");

    const completions = page.getByRole("group", { name: "Completions" });

    await expect(completions.getByRole("button", { name: "Fill tikka masala" })).toBeVisible();
    await expect(page.getByTestId("search-ghost")).toHaveText(/ka masala/);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/t05-${colorScheme}.png` });

    await field.press("ArrowRight");
    await expect(field).toHaveValue("tikka masala");
    await expect(page.getByTestId("search-ghost")).toBeHidden();

    // The search runs as if typed: the cards follow the filled text.
    await expect(
      page.locator("[data-recipe-card]").filter({ hasText: TITLE }).first()
    ).toBeVisible();
    await expect
      .poll(async () => {
        const cards = await page.locator("[data-recipe-card]").allInnerTexts();

        return cards.length > 0 && cards.every((text) => /tikka masala/i.test(text));
      })
      .toBe(true);

    await context.close();
  });
}
