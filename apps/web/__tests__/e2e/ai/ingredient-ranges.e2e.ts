/**
 * A range on an ingredient line, in a browser: "1 bis 2 EL" and "400-500 g" are imported as
 * ranges, shown as "1–2 tablespoons", scaled at both ends, added to groceries as the scaled upper
 * amount, and converted to US in one unit; a German paste's "1.000 g" is a thousand beside "0,5 l".
 * The real server, database, queue and tRPC are in the path.
 */
import type { Locator, Page } from "@playwright/test";

import type { FullRecipeDTO, GroceryDto } from "@norish/shared/contracts";

import type { SessionCookies } from "../harness/auth";
import { waitForRecipe } from "../harness/recipes";
import { deleteEveryGrocery, deleteEveryRecipe } from "../harness/reset";
import { callTrpc } from "../harness/trpc";
import { expect, test } from "./fixture";

test.describe.configure({ mode: "serial" });

const NAME = "Range stew";
const PASTE = [
  `title: ${NAME}`,
  "servings: 2",
  "ingredients:",
  "  - 400-500 g beef",
  "  - 1 bis 2 EL Olivenöl",
  "  - 3 eggs",
  "steps:",
  "  - Brown the beef in the oil.",
].join("\n");

let recipeId: string;

const UNIT = '[data-slot="ingredient-unit"]';
const SIZE = '[data-slot="ingredient-size"]';

/** The recipe page's line naming `name`. */
function lineOf(page: Page, name: string): Locator {
  return page.getByRole("listitem").filter({ hasText: name, visible: true }).first();
}

test.beforeAll(async ({ aiStack }) => {
  await deleteEveryRecipe();
  await deleteEveryGrocery();

  const { recipeIds } = await callTrpc<{ recipeIds: string[] }>(
    aiStack.baseURL,
    aiStack.ownerCookies,
    "recipes.importFromPaste",
    { text: PASTE }
  );

  recipeId = recipeIds[0]!;
});

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
});

test("an imported range keeps both amounts, and a line without one keeps one", async ({
  aiStack,
}) => {
  const recipe = await waitForRecipe(
    aiStack.baseURL,
    aiStack.ownerCookies,
    recipeId,
    (stored) => stored.recipeIngredients.length === 3
  );

  expect(
    recipe.recipeIngredients.map(({ amount, amountMax, unit }) => [amount, amountMax, unit])
  ).toEqual([
    [400, 500, "gram"],
    [1, 2, "tablespoon"],
    [3, null, null],
  ]);
});

test("the recipe page shows a range with an en dash, and scales both ends", async ({ page }) => {
  await page.goto(`/recipes/${recipeId}`);

  await expect(lineOf(page, "Olivenöl")).toContainText(/1–2\s*tablespoons/);
  await expect(lineOf(page, "beef")).toContainText(/400–500\s*grams/);
  await expect(lineOf(page, "eggs")).not.toContainText("–");

  await page.getByRole("button", { name: "More servings" }).first().click();

  await expect(lineOf(page, "beef")).toContainText(/600–750\s*grams/);
  await expect(lineOf(page, "Olivenöl")).toContainText(/1(\.5| ½) ?– ?3\s*tablespoons/);
  await expect(lineOf(page, "eggs")).toContainText(/4\.5|4 ½/);
});

test("Add to Groceries shows and adds a range's upper amount", async ({ aiStack, page }) => {
  await page.goto(`/recipes/${recipeId}`);
  await page.getByRole("button", { name: "Add", exact: true }).first().click();

  const panel = page.getByRole("dialog", { name: "Add to Groceries" });

  await expect(panel.getByRole("button").filter({ hasText: /500\s*grams/ })).toBeVisible();
  await expect(panel.getByRole("button").filter({ hasText: /2\s*tablespoons/ })).toBeVisible();
  await panel.getByRole("button", { name: "Add", exact: true }).click();
  await expect(panel).toBeHidden();

  await expect
    .poll(async () => {
      const { groceries } = await callTrpc<{ groceries: GroceryDto[] }>(
        aiStack.baseURL,
        aiStack.ownerCookies,
        "groceries.list"
      );

      return groceries
        .map(({ amount, unit }) => [Number(amount), unit])
        .sort((a, b) => Number(b[0]) - Number(a[0]));
    })
    .toEqual([
      [500, "gram"],
      [3, null],
      [2, "tablespoon"],
    ]);
});

test("after scaling, Add to Groceries shows and adds the scaled upper amount", async ({
  aiStack,
  page,
}) => {
  await deleteEveryGrocery();
  await page.goto(`/recipes/${recipeId}`);
  await page.getByRole("button", { name: "More servings" }).first().click();
  await expect(lineOf(page, "beef")).toContainText(/600–750\s*grams/);
  await page.getByRole("button", { name: "Add", exact: true }).first().click();

  const panel = page.getByRole("dialog", { name: "Add to Groceries" });

  await expect(panel.getByRole("button").filter({ hasText: /750\s*grams/ })).toBeVisible();
  await expect(panel.getByRole("button").filter({ hasText: /3\s*tablespoons/ })).toBeVisible();
  await panel.getByRole("button", { name: "Add", exact: true }).click();
  await expect(panel).toBeHidden();

  await expect
    .poll(async () => {
      const { groceries } = await callTrpc<{ groceries: GroceryDto[] }>(
        aiStack.baseURL,
        aiStack.ownerCookies,
        "groceries.list"
      );

      return groceries
        .map(({ amount, unit }) => [Number(amount), unit])
        .sort((a, b) => Number(b[0]) - Number(a[0]));
    })
    .toEqual([
      [750, "gram"],
      [4.5, null],
      [3, "tablespoon"],
    ]);
});

test("converting to US puts both ends of a range in one unit", async ({ aiStack, page }) => {
  await page.goto(`/recipes/${recipeId}`);
  await page.getByRole("button", { name: "Metric" }).first().click();
  await page.getByRole("menuitem", { name: "Convert to US", exact: true }).click();

  const converted: FullRecipeDTO = await waitForRecipe(
    aiStack.baseURL,
    aiStack.ownerCookies,
    recipeId,
    (stored) => stored.systemUsed === "us"
  );

  expect(
    converted.recipeIngredients
      .filter((line) => line.systemUsed === "us")
      .map(({ amount, amountMax, unit }) => [amount, amountMax, unit])
  ).toEqual([
    [14, 17.5, "ounce"],
    [1, 2, "tablespoon"],
    [3, null, null],
  ]);
  await expect(lineOf(page, "beef")).toContainText(/14 ?– ?17(\.5| ½)\s*ounces/);
});

test("a pasted recipe with comma decimals stores 1.000 g as a thousand", async ({ aiStack }) => {
  const { recipeIds } = await callTrpc<{ recipeIds: string[] }>(
    aiStack.baseURL,
    aiStack.ownerCookies,
    "recipes.importFromPaste",
    {
      text: [
        "title: Brot",
        "servings: 2",
        "ingredients:",
        "  - 1.000 g Mehl",
        "  - 0,5 l Milch",
        "steps:",
        "  - Backen.",
      ].join("\n"),
    }
  );
  const recipe = await waitForRecipe(
    aiStack.baseURL,
    aiStack.ownerCookies,
    recipeIds[0]!,
    (stored) => stored.recipeIngredients.length === 2
  );

  expect(
    recipe.recipeIngredients.map(({ ingredientName, amount, unit }) => [
      ingredientName,
      Number(amount),
      unit,
    ])
  ).toEqual([
    ["Mehl", 1000, "gram"],
    ["Milch", 0.5, "liter"],
  ]);
});

/** A pasted recipe of `lines`, once stored, and a share link to it. */
async function pasteSized(
  aiStack: { baseURL: string; ownerCookies: SessionCookies },
  title: string,
  lines: string[]
) {
  const { recipeIds } = await callTrpc<{ recipeIds: string[] }>(
    aiStack.baseURL,
    aiStack.ownerCookies,
    "recipes.importFromPaste",
    {
      text: [
        `title: ${title}`,
        "servings: 2",
        "ingredients:",
        ...lines.map((line) => `  - ${line}`),
        "steps:",
        "  - Boil.",
      ].join("\n"),
    }
  );
  const stored = await waitForRecipe(
    aiStack.baseURL,
    aiStack.ownerCookies,
    recipeIds[0]!,
    (recipe) => recipe.recipeIngredients.length === lines.length
  );
  const { url } = await callTrpc<{ url: string }>(
    aiStack.baseURL,
    aiStack.ownerCookies,
    "shareLinks.create",
    { target: { kind: "recipe", id: recipeIds[0] }, expiresIn: "forever" }
  );

  return {
    id: recipeIds[0]!,
    url,
    lines: stored.recipeIngredients.map(({ ingredientName, amount, unit }) => [
      ingredientName,
      amount == null ? null : Number(amount),
      unit,
    ]),
  };
}

test("the recipe page and a public share draw a size like a unit, in English and German", async ({
  aiStack,
  browser,
  page,
}) => {
  const counted = await pasteSized(aiStack, "Sized eggs", [
    "2 large eggs",
    "2 große Eier",
    "1 tbsp olive oil",
  ]);
  const other = await pasteSized(aiStack, "Sized shrimp", ["1 cup large shrimp", "large pears"]);

  // A size stays in the name; it is only shown like a unit.
  expect(counted.lines).toEqual([
    ["large eggs", 2, null],
    ["große Eier", 2, null],
    ["olive oil", 1, "tablespoon"],
  ]);
  expect(other.lines).toEqual([
    ["large shrimp", 1, "cup"],
    ["large pears", null, null],
  ]);

  const visitor = await browser.newContext({ baseURL: aiStack.baseURL });
  const shared = await visitor.newPage();

  // The server's own HTML already draws the size, so the first client render cannot differ.
  const html = await (
    await page.request.get(`/recipes/${counted.id}`, {
      headers: { "sec-fetch-dest": "document" },
    })
  ).text();

  expect(html).toMatch(/text-accent">large</);

  // A line's unit and its size word, in reading order.
  const unitAndSize = `${UNIT}:not(:empty), ${SIZE}`;

  for (const [reader, open] of [
    [page, (recipe: typeof counted) => page.goto(`/recipes/${recipe.id}`)],
    [shared, (recipe: typeof counted) => shared.goto(recipe.url)],
  ] as const) {
    await open(counted);
    for (const [line, styled] of [
      ["eggs", "large"],
      ["Eier", "große"],
      ["olive oil", "tbsp|tablespoon"],
    ] as const) {
      await expect(lineOf(reader, line).locator(unitAndSize)).toHaveText(
        new RegExp(`^(${styled})$`)
      );
    }

    const colourOf = (word: Locator) => word.evaluate((node) => getComputedStyle(node).color);
    const accent = await colourOf(lineOf(reader, "eggs").locator(SIZE));

    // A unit takes the size's colour; the rest of the name does not.
    await expect(
      lineOf(reader, "olive oil")
        .locator(UNIT)
        .getByText(/^(tbsp|tablespoon)$/)
    ).toHaveCSS("color", accent);
    expect(await colourOf(lineOf(reader, "Eier").getByText("Eier", { exact: true }))).not.toBe(
      accent
    );

    await open(other);
    // The row reads amount, unit, then name.
    await expect(lineOf(reader, "shrimp").locator(unitAndSize)).toHaveText([
      /^(cup|cups)$/,
      "large",
    ]);
    await expect(lineOf(reader, "pears").locator(unitAndSize)).toHaveText("large");
  }

  await visitor.close();
});
