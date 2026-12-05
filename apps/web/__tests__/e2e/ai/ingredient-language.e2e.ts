/**
 * A recipe's lines vote for a language, and a typed grocery reads in its writer's saved language:
 * a German paste's "1.000 g Mehl" imports as 1000 g, and "1,500 g" typed as a grocery is 1.5 g to a
 * German reader and 1500 g to an English one. The real server, database, queue and tRPC are in the path.
 */
import { randomUUID } from "node:crypto";
import type { BrowserContext } from "@playwright/test";

import type { GroceryDto } from "@norish/shared/contracts";

import type { SessionCookies } from "../harness/auth";
import type { ThrowawayUser } from "./admin-users-support";
import { closeAndDelete } from "../harness/accounts";
import { signedInContext, signIn } from "../harness/auth";
import { waitForRecipe } from "../harness/recipes";
import { callTrpc } from "../harness/trpc";
import { signUpThrowawayUser } from "./admin-users-support";
import { expect, test } from "./fixture";

/** The reader's language, written through their own profile. */
async function speak(baseURL: string, cookies: SessionCookies, locale: string): Promise<void> {
  const { user } = await callTrpc<{ user: { version: number } }>(baseURL, cookies, "user.get");

  await callTrpc(baseURL, cookies, "user.updatePreferences", {
    version: user.version,
    preferences: { locale, afterPlanning: "nothing", measurementSystem: "off" },
  });
}

async function groceries(baseURL: string, cookies: SessionCookies): Promise<GroceryDto[]> {
  return (await callTrpc<{ groceries: GroceryDto[] }>(baseURL, cookies, "groceries.list"))
    .groceries;
}

test("a German paste reads its thousands mark as German", async ({ page, aiStack }) => {
  const name = `Brot ${randomUUID().slice(0, 8)}`;
  const { recipeIds } = await callTrpc<{ recipeIds: string[] }>(
    aiStack.baseURL,
    aiStack.ownerCookies,
    "recipes.importFromPaste",
    {
      text: [
        `title: ${name}`,
        "servings: 2",
        "ingredients:",
        "  - 1.000 g Mehl",
        "  - 2 EL Öl",
        "  - 1 Prise Salz",
        "  - 1 Bund Petersilie",
        "steps:",
        "  - Backen.",
      ].join("\n"),
    }
  );
  const recipe = await waitForRecipe(
    aiStack.baseURL,
    aiStack.ownerCookies,
    recipeIds[0]!,
    (stored) => stored.recipeIngredients.length === 4
  );

  expect(recipe.recipeIngredients[0]).toMatchObject({
    amount: 1000,
    unit: "gram",
    ingredientName: "Mehl",
  });

  await page.goto(`/recipes/${recipe.id}`);
  await expect(
    page.getByRole("listitem").filter({ hasText: "Mehl", visible: true }).first()
  ).toContainText(/1000\s*g/);
});

test("a typed grocery reads in its writer's saved language", async ({ browser, aiStack }) => {
  const tag = randomUUID().slice(0, 8);
  const users: ThrowawayUser[] = [];
  const contexts: BrowserContext[] = [];
  /** A reader in `locale` types `text` as a grocery and gets back what it stored. */
  const typeGrocery = async (locale: string, add: string, placeholder: string, text: string) => {
    const user = await signUpThrowawayUser(aiStack, {
      email: `language-${locale}-${tag}@norish.test`,
      password: `language-${locale}-${tag}-password`,
      name: `Language ${locale} ${tag}`,
    });

    users.push(user);
    const cookies = await signIn(aiStack.baseURL, user);

    await speak(aiStack.baseURL, cookies, locale);
    const context = await signedInContext(browser, aiStack.baseURL, user);

    contexts.push(context);
    const page = await context.newPage();
    const unitsLoaded = page.waitForResponse(
      (response) => response.url().includes("config.units") && response.ok()
    );

    await page.goto("/groceries");
    await unitsLoaded;
    await page.getByRole("button", { name: add }).click();
    await page.getByPlaceholder(placeholder).fill(text);
    await page.getByPlaceholder(placeholder).press("Enter");

    await expect
      .poll(async () =>
        (await groceries(aiStack.baseURL, cookies)).map(({ name, amount, unit }) => [
          name,
          Number(amount),
          unit,
        ])
      )
      .not.toEqual([]);

    return (await groceries(aiStack.baseURL, cookies)).map(({ name, amount, unit }) => [
      name,
      Number(amount),
      unit,
    ]);
  };

  try {
    expect(
      await typeGrocery(
        "de-formal",
        "Eintrag hinzufügen",
        "z.B. 500g Hähnchenbrust",
        "1,500 g Kartoffeln"
      )
    ).toEqual([["Kartoffeln", 1.5, "gram"]]);
    expect(
      await typeGrocery("en", "Add Item", "e.g., 2 lbs chicken breast", "1,500 g potatoes")
    ).toEqual([["potatoes", 1500, "gram"]]);
  } finally {
    await closeAndDelete(contexts, users);
  }
});
