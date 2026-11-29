/**
 * Completions in the Library search: ghost text the forward arrow accepts, and buttons that fill
 * the field, in a real browser against the production-like stack.
 */
import { signedInContext } from "../harness/auth";
import { seedRecipe } from "./cookbooks-support";
import { expect, OWNER, test } from "./fixture";

const TITLE = "Chicken tikka masala";
// "tik" finds it by an ingredient; "tikka masala" does not.
const OTHER = "Lamb skewers";
// A title in the right-to-left field's own direction ("tik" there has no ghost).
const ARABIC_TITLE = "دجاج تيكا";
const SHOTS = process.env.SEARCH_COMPLETIONS_SHOTS;

const CASES = [
  { name: "light", colorScheme: "light", locale: "en", accept: "ArrowRight" },
  { name: "dark", colorScheme: "dark", locale: "en", accept: "ArrowRight" },
  { name: "rtl", colorScheme: "light", locale: "ar", accept: "ArrowLeft" },
] as const;

for (const { name, colorScheme, locale, accept } of CASES) {
  test(`"tik" then ${accept} fills the title and searches for it (${name})`, async ({
    browser,
    aiStack,
  }) => {
    await seedRecipe(TITLE);
    await seedRecipe(OTHER, ["1 tsp tikil spice"]);
    if (locale === "ar") await seedRecipe(ARABIC_TITLE);
    const context = await signedInContext(browser, aiStack.baseURL, OWNER, {
      viewport: { width: 1280, height: 760 },
      colorScheme,
    });

    // The owner saves no language, so the cookie picks one.
    await context.addCookies([{ name: "NEXT_LOCALE", value: locale, url: aiStack.baseURL }]);

    try {
      const page = await context.newPage();
      const cards = page.locator("[data-recipe-card]");
      const field = page.locator("#search-input");
      const ghost = page.getByTestId("search-ghost");

      await page.goto(`${aiStack.baseURL}/`);
      await expect(page.locator("html")).toHaveAttribute("lang", locale);
      await expect(page.locator("html")).toHaveAttribute("dir", locale === "ar" ? "rtl" : "ltr");
      await field.click();
      await field.pressSequentially("tik");

      // Latin text in the Arabic field would put its ghost on the wrong side: none, buttons stay.
      if (locale === "ar") {
        await expect(
          page.getByRole("group").getByRole("button", { name: /tikka masala/ })
        ).toBeVisible();
        await expect(ghost).toBeHidden();
        await field.fill("");
        await field.pressSequentially("دجا");
        await expect(ghost).toHaveText(/ج تيكا←$/);
        await expect(cards.filter({ hasText: ARABIC_TITLE })).not.toHaveCount(0);
        if (SHOTS) await page.screenshot({ path: `${SHOTS}/t05b-${name}.png` });
        await field.press(accept);
        await expect(field).toHaveValue(ARABIC_TITLE);
        await expect(ghost).toBeHidden();

        return;
      }

      await expect(
        page.getByRole("group").getByRole("button", { name: /tikka masala/ })
      ).toBeVisible();
      await expect(ghost).toHaveText(/ka masala→$/);
      await expect(cards.filter({ hasText: TITLE })).not.toHaveCount(0);
      await expect(cards.filter({ hasText: OTHER })).not.toHaveCount(0);
      if (SHOTS) await page.screenshot({ path: `${SHOTS}/t05b-${name}.png` });

      await field.press(accept);
      await expect(field).toHaveValue("tikka masala");
      await expect(ghost).toBeHidden();

      // The search runs as if typed: the recipe only "tik" found drops out.
      await expect(cards.filter({ hasText: OTHER })).toHaveCount(0);
      await expect(cards.filter({ hasText: TITLE })).not.toHaveCount(0);
    } finally {
      await context.close();
    }
  });
}
