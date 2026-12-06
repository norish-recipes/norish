/**
 * Reimport through the real stack: a recipe whose source is a URL is imported
 * again from it from the recipe's actions menu, and the page shows what the
 * site holds now in place of the edited recipe, under the same id.
 *
 * The site sits behind a bot check on loopback, so the Chromium renderer reads
 * it, as in page-renderers.e2e.ts.
 */
import type { Browser } from "@playwright/test";
import { chromium } from "@playwright/test";

import type { PageRenderersConfig } from "@norish/config/zod/server-config";

import type { RecipeSite } from "../harness/recipe-site";
import { freeHostPort } from "../harness/production-stack";
import { serveRecipeSite } from "../harness/recipe-site";
import { createRecipe, readRecipe } from "../harness/recipes";
import { callTrpc, submitMutation } from "../harness/trpc";
import { expect, test } from "./fixture";

const NAME = "Reimported Crepes";

/** Where to write the docs screenshot of the confirmation, when set. */
const SHOTS = process.env.REIMPORT_SHOTS;

/**
 * The site's recipe as the AI fallback reads it, for a machine without the
 * embedded Python parser; where the parser runs it reads the same recipe.
 */
const EXTRACTED = {
  name: NAME,
  description: null,
  notes: null,
  recipeYield: 2,
  prepTime: null,
  cookTime: null,
  totalTime: null,
  sourceSystem: "metric",
  recipeIngredient: { metric: ["2 eggs", "100 g flour"], us: ["2 eggs", "3.5 oz flour"] },
  recipeInstructions: {
    metric: ["Whisk the eggs into the flour."],
    us: ["Whisk the eggs into the flour."],
  },
  keywords: null,
  allergyIndications: [],
  videoUrl: null,
  categories: [],
  nutrition: { calories: null, fat: null, carbs: null, protein: null },
};

let browser: Browser;
let site: RecipeSite;
let before: PageRenderersConfig;

test.beforeAll(async ({ aiStack }) => {
  const port = await freeHostPort();

  browser = await chromium.launch({
    args: [`--remote-debugging-port=${port}`, "--ignore-certificate-errors"],
  });
  site = await serveRecipeSite(NAME);
  before = await callTrpc<PageRenderersConfig>(
    aiStack.baseURL,
    aiStack.ownerCookies,
    "admin.getPageRenderers"
  );
  await callTrpc(aiStack.baseURL, aiStack.ownerCookies, "admin.updatePageRenderers", {
    ...before,
    obscura: { enabled: false, endpoint: "" },
    chromium: { enabled: true, endpoint: `http://127.0.0.1:${port}` },
    solver: { enabled: false },
    allowPrivateAddresses: true,
  });
});

test.afterAll(async ({ aiStack }) => {
  await callTrpc(aiStack.baseURL, aiStack.ownerCookies, "admin.updatePageRenderers", before);
  await browser.close();
  await site.close();
});

test("a recipe from a URL is imported again in place from its actions menu", async ({
  aiStack,
  page,
}) => {
  const url = `${site.origin("recipes")}/recipe`;
  // As an import saved it and someone edited it since.
  const id = await createRecipe(
    aiStack.baseURL,
    aiStack.ownerCookies,
    "My edited crepes",
    ["3 eggs"],
    { url }
  );

  aiStack.ai.control.reset();
  aiStack.ai.control.enqueue({ kind: "success", content: JSON.stringify(EXTRACTED) });

  await page.goto(`/recipes/${id}`);
  // `.first()`: the recipe renders in both the desktop and mobile layouts.
  await expect(page.getByRole("heading", { name: "My edited crepes" }).first()).toBeVisible();

  await page.getByRole("button", { name: "Actions" }).first().click();
  const item = page.getByRole("menuitem", { name: "Reimport from URL" });

  if (SHOTS) {
    await item.hover();
    await page.waitForTimeout(400);
    await page.getByRole("menu").screenshot({ path: `${SHOTS}/reimport-menu.png` });
  }
  await item.click();

  const modal = page.getByTestId("reimport-recipe-modal");

  await expect(modal).toContainText(url);
  if (SHOTS) {
    // The dialog eases in.
    await page.waitForTimeout(600);
    await modal.screenshot({ path: `${SHOTS}/reimport-confirm.png` });
  }
  await submitMutation(page, "recipes.reimport", () =>
    modal.getByRole("button", { name: "Reimport" }).click()
  );

  // The realtime update writes the new recipe into the open page.
  await expect(page.getByRole("heading", { name: NAME }).first()).toBeVisible({
    timeout: 60_000,
  });
  await expect(page.getByText("Recipe reimported")).toBeVisible();
  await expect(page.getByText("Whisk the eggs into the flour.").first()).toBeVisible();

  const recipe = await readRecipe(aiStack.baseURL, aiStack.ownerCookies, id);

  expect(recipe?.name).toBe(NAME);
  expect(recipe?.url).toBe(url);
  expect(recipe?.recipeIngredients.some((line) => /flour/.test(line.ingredientName))).toBe(true);
});
