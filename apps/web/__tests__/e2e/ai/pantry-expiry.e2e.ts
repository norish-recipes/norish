import { randomUUID } from "node:crypto";

import type { GroceryDto } from "@norish/shared/contracts/dto/groceries";
import type { PantryIngredientDto } from "@norish/shared/contracts/dto/pantry";
import { dateInTimeZone } from "@norish/shared/lib/reader-today";

import { openAddToPantry, typeExpiryDate } from "../harness/pantry";
import { createRecipe, waitForRecipe } from "../harness/recipes";
import { callTrpc } from "../harness/trpc";
import { expect, test } from "./fixture";
import { toggleFilter } from "./pantry-support";

test("an entry is added with amount and date, thrown away, run out, bought and restocked", async ({
  aiStack,
  page,
}) => {
  const { baseURL, ownerCookies } = aiStack;
  const tomorrow = new Date(Date.now() + 86_400_000);
  const yesterday = dateInTimeZone(new Date(Date.now() - 86_400_000), "UTC");
  const read = () => callTrpc<PantryIngredientDto[]>(baseURL, ownerCookies, "pantry.list");
  const card = (name: string) => page.locator(`[data-pantry-ingredient="${name}"]`);

  try {
    await callTrpc(baseURL, ownerCookies, "pantry.add", {
      id: randomUUID(),
      name: "stale plum",
      amount: 2,
      expiryDate: yesterday,
    });
    await page.goto("/groceries/pantry");

    const add = await openAddToPantry(page);

    await add.getByTestId("pantry-name").fill("6 fresh fig");
    await expect(add.getByLabel("Amount")).toHaveValue("6");
    await typeExpiryDate(add, tomorrow);
    await add.getByTestId("add-pantry-ingredient").click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(card("fresh fig")).toContainText("6×");
    await expect(card("fresh fig")).toContainText("Expires tomorrow");

    await expect(card("stale plum")).toContainText("Expired");
    await card("stale plum").getByRole("button", { name: "stale plum", exact: true }).click();
    const panel = page.getByRole("dialog", { name: "stale plum" });

    await panel.getByRole("button", { name: "Thrown away" }).click();
    await expect(panel.getByRole("button", { name: "Undo" })).toBeVisible();
    await expect(panel).toContainText("Saving marks stale plum as run out.");
    // Nothing changes before Save.
    expect((await read()).find((food) => food.name === "stale plum")?.runOut).toBe(false);
    await panel.getByTestId("pantry-food-save").click();
    await expect(card("stale plum")).toContainText("Run out");
    await expect
      .poll(async () => (await read()).find((food) => food.name === "stale plum")?.runOut)
      .toBe(true);

    await card("stale plum").getByRole("button", { name: "Add to groceries" }).click();
    await expect(card("stale plum").getByTestId("on-the-list")).toBeVisible();

    await card("stale plum").getByRole("button", { name: "Restock" }).focus();
    await page.keyboard.press("Enter");
    await panel.getByRole("button", { name: "Done" }).click();
    // Held like any other change, until Save.
    expect((await read()).find((food) => food.name === "stale plum")?.runOut).toBe(true);
    await panel.getByTestId("pantry-food-save").focus();
    await page.keyboard.press("Enter");
    await expect(card("stale plum")).not.toContainText("Run out");
    // The Restock button went with the Save, so the keyboard goes on from its card.
    await expect(card("stale plum")).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(card("stale plum").locator(":focus")).toHaveCount(1);
    await expect
      .poll(async () => (await read()).find((food) => food.name === "stale plum")?.runOut)
      .toBe(false);
  } finally {
    const { groceries } = await callTrpc<{ groceries: GroceryDto[] }>(
      baseURL,
      ownerCookies,
      "groceries.list"
    );
    const bought = groceries.filter((grocery) => grocery.name === "stale plum");

    if (bought.length)
      await callTrpc(baseURL, ownerCookies, "groceries.delete", {
        groceries: bought.map(({ id, version }) => ({ id, version })),
      });
    for (const { id, name, version } of await read())
      if (name === "stale plum" || name === "fresh fig")
        await callTrpc(baseURL, ownerCookies, "pantry.remove", { id, seen: [{ id, version }] });
  }
});

test("a food's panel takes the keyboard, and gives it back to the card", async ({
  aiStack,
  page,
}) => {
  const { baseURL, ownerCookies } = aiStack;
  const id = randomUUID();

  await callTrpc(baseURL, ownerCookies, "pantry.add", { id, name: "quiet quince" });
  try {
    await page.goto("/groceries/pantry");
    const card = page.getByRole("button", { name: "quiet quince", exact: true });
    const panel = page.getByRole("dialog", { name: "quiet quince" });

    await card.focus();
    await page.keyboard.press("Enter");
    await expect(panel).toBeVisible();
    await page.keyboard.press("Tab");
    await expect(panel.locator(":focus")).toHaveCount(1);
    await page.keyboard.press("Escape");
    await expect(panel).toHaveCount(0);
    await expect(card).toBeFocused();
  } finally {
    await callTrpc(baseURL, ownerCookies, "pantry.remove", { id, seen: [{ id, version: 1 }] });
  }
});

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
    await toggleFilter(page, "Ingredients at home");

    const cards = page
      .locator("[data-recipe-card]")
      .filter({ hasText: /Use up the pears|All in stock/ });

    await expect(cards).toContainText([
      "50% of the ingredients at home",
      "100% of the ingredients at home",
    ]);
    await expect(cards).toContainText(["Use up the pears", "All in stock"]);
    await expect(cards.first().getByTestId("expiring-food")).toHaveText(
      "Expires tomorrow: winter pear"
    );
  } finally {
    for (const id of [pear, flour])
      await callTrpc(baseURL, ownerCookies, "pantry.remove", { id, seen: [{ id, version: 1 }] });
    if (recipes.length) await callTrpc(baseURL, ownerCookies, "recipes.delete", { recipes });
  }
});
