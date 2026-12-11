// From 1024 px sign-in stands beside a drifting photo wall, still under reduced motion; below
// that the page is as before. Signing in works with the wall shown.
import { expect, OWNER, test } from "./fixture";

test("sign-in shows the photo wall from 1024 px and signs in beside it", async ({
  browser,
  aiStack,
}) => {
  const context = await browser.newContext({
    baseURL: aiStack.baseURL,
    viewport: { width: 1280, height: 800 },
  });
  const page = await context.newPage();

  try {
    await page.goto("/login");
    const wall = page.getByTestId("sign-in-wall");
    const column = wall.locator(":scope > div").first();

    await expect(wall).toBeVisible();
    // Loaded signed out: the proxy leaves /brand to anyone.
    await expect
      .poll(() =>
        wall
          .locator("img")
          .first()
          .evaluate((img: HTMLImageElement) => img.naturalWidth)
      )
      .toBeGreaterThan(0);
    await expect(column).toHaveCSS("animation-name", "sign-in-wall-drift");

    // The drift moves a column a quarter of its height, so each column must be exactly four
    // copies tall (one copy: from its first photo to the next copy's) or the loop snaps.
    const seams = await wall.locator(":scope > div").evaluateAll((columns) =>
      columns.map((element) => {
        const [first, , , next] = [...element.querySelectorAll("img")].map(
          (photo) => photo.getBoundingClientRect().top
        );
        const loop = (next ?? 0) - (first ?? 0);

        return element.getBoundingClientRect().height - 4 * loop;
      })
    );

    expect(seams).toHaveLength(4);
    for (const seam of seams) expect(seam).toBeCloseTo(0, 0);

    await page.emulateMedia({ reducedMotion: "reduce" });
    await expect(column).toHaveCSS("animation-name", "none");
    await page.emulateMedia({ reducedMotion: null });

    await page.setViewportSize({ width: 800, height: 800 });
    await expect(wall).toBeHidden();
    await page.setViewportSize({ width: 1280, height: 800 });
    await expect(wall).toBeVisible();

    await page.getByLabel("Email").fill(OWNER.email);
    await page.getByLabel("Password").fill(OWNER.password);
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await expect(page).toHaveURL(/\/$/, { timeout: 15_000 });
  } finally {
    await context.close();
  }
});
