import { createServer } from "node:http";
import type { Page } from "@playwright/test";
import type { AddressInfo } from "node:net";

import { createRecipe, openTab, waitForRecipe } from "../harness/recipes";
import { callTrpc } from "../harness/trpc";
import { expect, test } from "./fixture";

/** Two hosts on one loopback server. Only localhost declares a site icon. */
async function serveSites() {
  const requests: string[] = [];
  const server = createServer((request, response) => {
    const hasIcon = request.headers.host?.startsWith("localhost:");

    requests.push(`${request.headers.host?.split(":")[0]}${request.url}`);
    if (request.url === "/") {
      const link = hasIcon ? '<link rel="icon" href="/soup.svg">' : "";

      response
        .writeHead(200, { "content-type": "text/html" })
        .end(`<html><head>${link}</head></html>`);
    } else if (hasIcon && request.url === "/soup.svg") {
      response
        .writeHead(200, { "content-type": "image/svg+xml" })
        .end(
          '<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"><circle cx="32" cy="32" r="24" fill="tomato"/></svg>'
        );
    } else {
      response.writeHead(404).end();
    }
  });

  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;

  return {
    requests,
    withIcon: `http://localhost:${port}/soup`,
    withoutIcon: `http://127.0.0.1:${port}/soup`,
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}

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

test("the Source row shows the site's icon to the owner and a visitor, or the globe without one", async ({
  aiStack: { baseURL, ownerCookies },
  browser,
  page,
}) => {
  const sites = await serveSites();
  const steps = [{ order: 0, step: "Simmer.", systemUsed: "metric" }];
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
