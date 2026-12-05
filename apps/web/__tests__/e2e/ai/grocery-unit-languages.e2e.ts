/**
 * A grocery unit typed in one language reads in a housemate's: "2 EL Öl" typed in German is
 * "2 tbsp Öl" to an English housemate, in the list and in the edit field, saving the edit untouched
 * writes nothing, and it groups with a recipe's tablespoon line added through Add to Groceries.
 */
import { randomUUID } from "node:crypto";
import type { BrowserContext, Page } from "@playwright/test";

import type { GroceryDto } from "@norish/shared/contracts";

import type { SessionCookies } from "../harness/auth";
import type { ThrowawayUser } from "./admin-users-support";
import { closeAndDelete } from "../harness/accounts";
import { signedInContext, signIn } from "../harness/auth";
import { setDevicePreferences } from "../harness/device-preferences";
import { rowFor } from "../harness/groceries";
import { waitForRecipe } from "../harness/recipes";
import { callTrpc } from "../harness/trpc";
import { signUpThrowawayUser } from "./admin-users-support";
import { expect, test } from "./fixture";

type Household = { id: string; version: number; joinCode?: string | null };

async function householdOf(baseURL: string, cookies: SessionCookies): Promise<Household> {
  const { household } = await callTrpc<{ household: Household }>(
    baseURL,
    cookies,
    "households.get"
  );

  return household;
}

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

test("a unit typed in German reads in English, edits untouched and groups with a recipe's line", async ({
  browser,
  aiStack,
}) => {
  const tag = randomUUID().slice(0, 8);
  const users: ThrowawayUser[] = [];
  const contexts: BrowserContext[] = [];
  const housemate = async (role: string, locale: string) => {
    const user = await signUpThrowawayUser(aiStack, {
      email: `units-${role}-${tag}@norish.test`,
      password: `units-${role}-${tag}-password`,
      name: `Units ${role} ${tag}`,
    });

    users.push(user);
    const cookies = await signIn(aiStack.baseURL, user);

    await speak(aiStack.baseURL, cookies, locale);
    const context = await signedInContext(browser, aiStack.baseURL, user);

    contexts.push(context);

    return { cookies, page: await context.newPage() };
  };

  try {
    const german = await housemate("de", "de-formal");
    const english = await housemate("en", "en");
    const { baseURL } = aiStack;

    // The English housemate joins the German one's household.
    const own = await householdOf(baseURL, german.cookies);

    await callTrpc(baseURL, german.cookies, "households.regenerateCode", {
      householdId: own.id,
      version: own.version,
    });
    const code = (await householdOf(baseURL, german.cookies)).joinCode!;

    await callTrpc(baseURL, english.cookies, "households.join", { code });
    await expect.poll(async () => (await householdOf(baseURL, english.cookies)).id).toBe(own.id);
    for (const kind of ["desktop", "phone"] as const) {
      await setDevicePreferences(baseURL, english.cookies, kind, { unitStyle: "abbreviated" });
    }

    // Typed in German once the units map is in (a grocery typed before it keeps its unit word).
    const unitsLoaded = german.page.waitForResponse(
      (response) => response.url().includes("config.units") && response.ok()
    );

    await german.page.goto("/groceries");
    await unitsLoaded;
    await german.page.getByRole("button", { name: "Eintrag hinzufügen" }).click();
    await german.page.getByPlaceholder("z.B. 500g Hähnchenbrust").fill("2 EL Öl");
    await german.page.getByPlaceholder("z.B. 500g Hähnchenbrust").press("Enter");
    await expect
      .poll(async () =>
        (await groceries(baseURL, german.cookies)).map(({ name, amount, unit }) => [
          name,
          Number(amount),
          unit,
        ])
      )
      .toEqual([["Öl", 2, "tablespoon"]]);

    // Read in English, in the list and in the edit field.
    const page: Page = english.page;
    const [typed] = await groceries(baseURL, english.cookies);

    await page.goto("/groceries");
    await expect(rowFor(page, "Öl")).toContainText(/2\s*tbsp/);
    await rowFor(page, "Öl").getByRole("button").filter({ hasText: "Öl" }).click();

    const panel = page.getByRole("dialog", { name: "Edit Grocery" });
    const field = panel.getByPlaceholder("e.g., milk every week");

    await expect(field).toHaveValue("2 tbsp Öl");

    // Saved untouched, nothing is written.
    const updates: string[] = [];

    page.on("request", (request) => {
      if (/\/api\/trpc\/[^?]*groceries\.(update|detachRecurring)/.test(request.url())) {
        updates.push(request.url());
      }
    });
    await panel.getByRole("button", { name: "Save" }).click();
    await expect(panel).toBeHidden();

    const [after] = await groceries(baseURL, english.cookies);

    expect(updates).toEqual([]);
    expect(after).toMatchObject({
      id: typed!.id,
      version: typed!.version,
      name: "Öl",
      unit: "tablespoon",
    });
    expect(Number(after!.amount)).toBe(2);

    // A recipe's tablespoon line, added through Add to Groceries, joins it in one group.
    const { recipeIds } = await callTrpc<{ recipeIds: string[] }>(
      baseURL,
      english.cookies,
      "recipes.importFromPaste",
      {
        text: [
          `title: Units dressing ${tag}`,
          "servings: 2",
          "ingredients:",
          "  - 1 tbsp Öl",
          "steps:",
          "  - Whisk.",
        ].join("\n"),
      }
    );
    const recipe = await waitForRecipe(
      baseURL,
      english.cookies,
      recipeIds[0]!,
      (stored) => stored.recipeIngredients.length === 1
    );

    expect(recipe.recipeIngredients[0]).toMatchObject({ unit: "tablespoon", ingredientName: "Öl" });

    await page.goto(`/recipes/${recipe.id}`);
    await page.getByRole("button", { name: "Add", exact: true }).first().click();

    const adding = page.getByRole("dialog", { name: "Add to Groceries" });

    await expect(adding.getByRole("button").filter({ hasText: /1\s*tbsp/ })).toBeVisible();
    await adding.getByRole("button", { name: "Add", exact: true }).click();
    await expect(adding).toBeHidden();
    await expect
      .poll(async () =>
        (await groceries(baseURL, english.cookies))
          .map(({ amount, unit }) => [Number(amount), unit] as const)
          .sort(([a], [b]) => a - b)
      )
      .toEqual([
        [1, "tablespoon"],
        [2, "tablespoon"],
      ]);

    await page.goto("/groceries");
    await expect(rowFor(page, "Öl")).toContainText(/3\s*tbsp/);
    await expect(page.locator('[data-grocery-name="Öl"]:visible')).toHaveCount(1);
  } finally {
    await closeAndDelete(contexts, users);
  }
});
