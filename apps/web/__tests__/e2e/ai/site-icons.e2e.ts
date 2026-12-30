import type { Page } from "@playwright/test";

import { createRecipe, openTab, waitForRecipe } from "../harness/recipes";
import { deleteEverySiteIcon } from "../harness/reset";
import { serveSites } from "../harness/site-icons";
import { callTrpc } from "../harness/trpc";
import { expect, test } from "./fixture";

// Without a step the desktop page has no tab switch for openTab.
const steps = [{ order: 0, step: "Simmer.", systemUsed: "metric" }];

async function sourceRow(page: Page, url: string, host: string) {
  await page.goto(url);
  await openTab(page, "Info");

  return page.getByRole("link", { name: `Source ${host}`, exact: true }).filter({ visible: true });
}

async function expectSiteIcon(page: Page, url: string, icon: string) {
  const row = await sourceRow(page, url, "localhost");
  const image = row.locator("img");

  await expect(image).toBeVisible();
  await expect(image).toHaveJSProperty("src", new URL(icon, page.url()).href);
  await expect(image).toHaveJSProperty("naturalWidth", 64);
  await expect(row.getByTestId("source-globe")).toHaveCount(0);
}

test.beforeEach(() => deleteEverySiteIcon());

test("the Source row shows the site's icon to the owner and a visitor, or the globe without one", async ({
  aiStack: { baseURL, ownerCookies },
  browser,
  page,
}) => {
  const sites = await serveSites();
  const visitor = await browser.newContext({ baseURL, viewport: { width: 390, height: 844 } });

  try {
    const id = await createRecipe(baseURL, ownerCookies, "Tomato soup", ["tomato"], {
      steps,
      url: sites.withIcon,
    });
    const { siteIcon } = await waitForRecipe(
      baseURL,
      ownerCookies,
      id,
      (recipe) => !!recipe.siteIcon
    );

    if (!siteIcon) throw new Error("The recipe has no site icon");
    expect(siteIcon).toMatch(/^\/site-icons\/[a-f0-9]{32}\.webp$/);
    await expectSiteIcon(page, `/recipes/${id}`, siteIcon);

    const { url } = await callTrpc<{ url: string }>(baseURL, ownerCookies, "shareLinks.create", {
      target: { kind: "recipe", id },
    });

    await expectSiteIcon(await visitor.newPage(), url, siteIcon);

    const plain = await createRecipe(baseURL, ownerCookies, "Onion soup", ["onion"], {
      steps,
      url: sites.withoutIcon,
    });

    // The last place the worker looks: until then the globe says nothing about the site.
    await expect.poll(() => sites.requests, { timeout: 30_000 }).toContain("127.0.0.1/favicon.ico");
    const row = await sourceRow(page, `/recipes/${plain}`, "127.0.0.1");

    await expect(row.getByTestId("source-globe")).toBeVisible();
    await expect(row.locator("img")).toHaveCount(0);
  } finally {
    await visitor.close();
    await sites.close();
  }
});

test("the globe stays when the site's icon fails before the page hydrates", async ({
  aiStack: { baseURL, ownerCookies },
  page,
}) => {
  const sites = await serveSites();

  try {
    const id = await createRecipe(baseURL, ownerCookies, "Leek soup", ["leek"], {
      steps,
      url: sites.withIcon,
    });
    const { siteIcon } = await waitForRecipe(
      baseURL,
      ownerCookies,
      id,
      (recipe) => !!recipe.siteIcon
    );
    let iconAnswered = () => {};
    const iconFailed = new Promise<void>((resolve) => (iconAnswered = resolve));

    await page.route("**/site-icons/*", async (route) => {
      await route.fulfill({ status: 404 });
      iconAnswered();
    });
    // Scripts wait for the 404, so the image has always failed before React hydrates.
    await page.route("**/_next/static/**/*.js", async (route) => {
      await iconFailed;
      await route.continue();
    });

    const navigation = page.waitForResponse((response) => response.request().isNavigationRequest());
    const row = await sourceRow(page, `/recipes/${id}`, "localhost");

    // Only an image the server drew can fail before hydration.
    expect(await (await navigation).text()).toContain(`src="${siteIcon}"`);
    await expect(row.locator("img")).toHaveCount(0);
    await expect(row.getByTestId("source-globe")).toBeVisible();
  } finally {
    await sites.close();
  }
});
