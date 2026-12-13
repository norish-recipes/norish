import { randomUUID } from "node:crypto";

import { dateInTimeZone } from "@norish/shared/lib/reader-today";

import { createRecipe, waitForRecipe } from "../harness/recipes";
import { callTrpc } from "../harness/trpc";
import { expect, test } from "./fixture";

test("Ingredients at home puts an expiring food ahead of a fully stocked recipe", async ({
  aiStack,
  page,
}) => {
  const { baseURL, ownerCookies } = aiStack;
  const tomorrow = dateInTimeZone(new Date(Date.now() + 86_400_000), "UTC");
  const recipes: { id: string; version: number }[] = [];
  const pear = randomUUID();
  const flour = randomUUID();

  try {
    for (const [name, lines] of [
      ["Use up the pears", ["winter pear", "summer berry"]],
      ["All in stock", ["rye flour"]],
    ] as const) {
      const id = await createRecipe(baseURL, ownerCookies, name, lines);
      const { version } = await waitForRecipe(
        baseURL,
        ownerCookies,
        id,
        (recipe) => recipe.recipeIngredients.length === lines.length
      );

      recipes.push({ id, version });
    }
    await callTrpc(baseURL, ownerCookies, "pantry.add", {
      id: pear,
      name: "winter pear",
      expiryDate: tomorrow,
    });
    await callTrpc(baseURL, ownerCookies, "pantry.add", { id: flour, name: "rye flour" });

    await page.goto("/");
    await page.getByRole("button", { name: "Filters" }).click();
    const filters = page.getByRole("dialog", { name: "Filters" });

    await filters.getByRole("button", { name: "Ingredients at home" }).click();
    await filters.getByRole("button", { name: "Apply" }).click();

    const cards = page
      .locator("[data-recipe-card]")
      .filter({ hasText: /Use up the pears|All in stock/ });

    await expect(cards).toContainText([
      "50% of the ingredients at home",
      "100% of the ingredients at home",
    ]);
    await expect(cards).toContainText(["Use up the pears", "All in stock"]);
  } finally {
    for (const id of [pear, flour])
      await callTrpc(baseURL, ownerCookies, "pantry.remove", { id, seen: [{ id, version: 1 }] });
    if (recipes.length) await callTrpc(baseURL, ownerCookies, "recipes.delete", { recipes });
  }
});
