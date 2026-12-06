import { signIn } from "../harness/auth";
import {
  expect,
  SEEDED_COOKBOOK_ID,
  SEEDED_RECIPE_ID,
  SEEDED_RECIPE_NAME,
  test,
  USER_A,
} from "./fixture";

test("opens a recipe and keeps its cookbook destination without URL.parse", async ({
  browser,
  offlineHarness: offline,
}) => {
  // Its own context: the shared page must keep URL.parse and stay unwarmed for the offline specs.
  await offline.transition("live");
  const context = await browser.newContext({ baseURL: offline.baseURL, serviceWorkers: "block" });

  try {
    await context.addCookies(await signIn(offline.baseURL, USER_A));
    await context.addInitScript(() => Reflect.deleteProperty(URL, "parse"));
    const page = await context.newPage();
    const errors: Error[] = [];

    page.on("pageerror", (error) => errors.push(error));

    const cookbookPath = `/cookbooks/${SEEDED_COOKBOOK_ID}`;

    await page.goto(`/recipes/${SEEDED_RECIPE_ID}?from=${encodeURIComponent(cookbookPath)}`);
    await expect(
      page.getByText(SEEDED_RECIPE_NAME).filter({ visible: true }).first()
    ).toBeVisible();
    await expect(
      page.locator(`a[href="${cookbookPath}"]`).filter({ visible: true }).first()
    ).toBeVisible();
    expect(errors).toEqual([]);
  } finally {
    await context.close();
  }
});
