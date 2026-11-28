/**
 * Saving from a Share Link, end to end: a reader signed in from another household saves the
 * shared recipe, then the same link opens their household's copy, also after a fresh load. A
 * reader who may already use the original opens it instead, and a phone hands the page to the app.
 */
import { devices } from "@playwright/test";

import { signedInContext, signIn } from "../harness/auth";
import { readRecipe } from "../harness/recipes";
import { callTrpc, queryTrpc } from "../harness/trpc";
import { seedRecipe } from "./cookbooks-support";
import { expect, MEMBER, test } from "./fixture";
import { supplyProvenance } from "./provenance-support";

const DEFAULT_POLICY = { view: "everyone", edit: "household", delete: "household" };

test("another household saves a shared recipe, then the link opens its copy", async ({
  page,
  aiStack,
  browser,
}) => {
  const name = `Saved Share Shakshuka ${Date.now()}`;
  const recipeId = await seedRecipe(name);
  const { url } = await callTrpc<{ url: string }>(
    aiStack.baseURL,
    aiStack.ownerCookies,
    "shareLinks.create",
    { target: { kind: "recipe", id: recipeId }, expiresIn: "forever" }
  );
  const note = "From the market in Fez";
  const reader = await signedInContext(browser, aiStack.baseURL, MEMBER);
  let copyId: string | null = null;

  await supplyProvenance(aiStack, name, { provenanceNote: note });
  // Only a reader who may not use the original saves a copy of it.
  await callTrpc(aiStack.baseURL, aiStack.ownerCookies, "admin.updateRecipePermissionPolicy", {
    ...DEFAULT_POLICY,
    view: "household",
  });

  try {
    // The sharing household gets no button of its own.
    await page.goto(url);
    await expect(page.getByText(name).first()).toBeVisible();
    await expect(page.getByRole("button", { name: "Save" })).toHaveCount(0);

    const shared = await reader.newPage();

    await shared.goto(url);
    await shared.getByRole("button", { name: "Save", exact: true }).click();
    const open = shared.getByRole("button", { name: "Open copy" });

    await expect(open).toBeVisible();
    await shared.reload();
    await expect(open).toBeVisible();
    await expect(shared.getByRole("button", { name: "Save", exact: true })).toHaveCount(0);

    // On a phone the page's end scrolls clear of the pill.
    const viewport = shared.viewportSize();

    await shared.setViewportSize({ width: 390, height: 844 });
    await shared.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await expect
      .poll(() =>
        open.evaluate((pill) => {
          const ends = [...document.querySelectorAll('main [data-slot="card"]')]
            .map((card) => card.getBoundingClientRect())
            .filter((rect) => rect.height > 0)
            .map((rect) => rect.bottom);

          return pill.getBoundingClientRect().top - Math.max(...ends);
        })
      )
      .toBeGreaterThan(0);
    if (viewport) await shared.setViewportSize(viewport);

    await open.click();
    await expect(shared).toHaveURL(/\/recipes\/[0-9a-f-]{36}$/);
    copyId = shared.url().split("/").pop() ?? null;
    expect(copyId).not.toBe(recipeId);
    await expect(shared.getByText(name).first()).toBeVisible();

    // The copy carries everything of the recipe itself, its provenance note too.
    const copy = await readRecipe(
      aiStack.baseURL,
      await signIn(aiStack.baseURL, MEMBER),
      copyId ?? ""
    );

    expect(copy?.provenanceNote).toBe(note);
  } finally {
    await callTrpc(
      aiStack.baseURL,
      aiStack.ownerCookies,
      "admin.updateRecipePermissionPolicy",
      DEFAULT_POLICY
    );
    await reader.close();
    if (copyId) {
      const cookies = await signIn(aiStack.baseURL, MEMBER);
      const copy = await readRecipe(aiStack.baseURL, cookies, copyId);

      if (copy) {
        await callTrpc(aiStack.baseURL, cookies, "recipes.delete", {
          recipes: [{ id: copyId, version: copy.version }],
        });
      }
    }
  }
});

test("a reader who may use the original opens it, and nothing is saved", async ({
  aiStack,
  browser,
}) => {
  const name = `Open Original Harira ${Date.now()}`;
  const recipeId = await seedRecipe(name);
  const { url } = await callTrpc<{ url: string }>(
    aiStack.baseURL,
    aiStack.ownerCookies,
    "shareLinks.create",
    { target: { kind: "recipe", id: recipeId }, expiresIn: "forever" }
  );
  const reader = await signedInContext(browser, aiStack.baseURL, MEMBER);

  try {
    // Under the Everyone policy the reader's household already sees the recipe.
    const shared = await reader.newPage();

    await shared.goto(url);
    await expect(shared.getByRole("button", { name: "Save", exact: true })).toHaveCount(0);
    await shared.getByRole("button", { name: "Open recipe" }).click();
    await expect(shared).toHaveURL(new RegExp(`/recipes/${recipeId}$`));
    await expect(shared.getByText(name).first()).toBeVisible();

    // The original is the only recipe of that name: no copy was saved.
    const { recipes } = await queryTrpc<{ recipes: { id: string; name: string }[] }>(
      aiStack.baseURL,
      await signIn(aiStack.baseURL, MEMBER),
      "recipes.list",
      { search: name }
    );

    expect(recipes.filter((recipe) => recipe.name === name).map((recipe) => recipe.id)).toEqual([
      recipeId,
    ]);
  } finally {
    await reader.close();
  }
});

test("a phone's browser offers the share page to the app, a desktop's does not", async ({
  aiStack,
  browser,
}) => {
  const recipeId = await seedRecipe(`Open In App Tagine ${Date.now()}`);
  const { url } = await callTrpc<{ url: string }>(
    aiStack.baseURL,
    aiStack.ownerCookies,
    "shareLinks.create",
    { target: { kind: "recipe", id: recipeId }, expiresIn: "forever" }
  );
  const path = new URL(url, aiStack.baseURL).pathname.slice(1);
  const server = encodeURIComponent(new URL(aiStack.baseURL).origin);
  const opened = async (device: (typeof devices)[string]) => {
    const context = await browser.newContext({ ...device, baseURL: aiStack.baseURL });
    const page = await context.newPage();

    await page.goto(url);
    await expect(
      page
        .getByText(/Open In App Tagine/)
        .filter({ visible: true })
        .first()
    ).toBeVisible();

    return { context, control: page.getByTestId("open-in-app") };
  };

  const iphone = await opened(devices["iPhone 13"]);

  await expect(iphone.control).toHaveAttribute("href", `norish://${path}?server=${server}`);
  await expect(iphone.control).toHaveText("Open in app");
  await iphone.context.close();

  const android = await opened(devices["Pixel 7"]);

  // The page itself is the fallback, so a phone without the app stays on it.
  await expect(android.control).toHaveAttribute(
    "href",
    new RegExp(
      `^intent://${path}\\?server=${server}#Intent;scheme=norish;package=dev\\.norish\\.app;S\\.browser_fallback_url=.+;end$`
    )
  );
  await android.context.close();

  const desktop = await opened(devices["Desktop Chrome"]);

  await expect(desktop.control).toHaveCount(0);
  await desktop.context.close();
});
