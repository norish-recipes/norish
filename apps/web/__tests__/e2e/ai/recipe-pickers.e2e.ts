/** The recipe form's Tag, Cuisine and Category pickers make an entry only through their "Create"
 * row (ADR-0043); one typed in another case is picked, not made twice. */
import type { Page } from "@playwright/test";

import { userIdOf } from "../harness/accounts";
import { signedInContext, signIn } from "../harness/auth";
import { seedRecipe, waitForRecipe } from "../harness/recipes";
import { settled } from "../harness/settled";
import { callTrpc, queryTrpc } from "../harness/trpc";
import { expect, MEMBER, test } from "./fixture";

type Entry = { id: string; name: string };

const DEFAULT_POLICY = { view: "everyone", edit: "household", delete: "household" };

type Kind = "tag" | "cuisine" | "category";

/** The form fills its lines once units load; a save before that finds none. */
async function openEditor(page: Page, recipeId: string, name: string) {
  await page.goto(`/recipes/edit/${recipeId}`);
  await expect(page.getByLabel("Recipe Name")).toHaveValue(name);
  await expect
    .poll(() =>
      page
        .locator("textarea")
        .evaluateAll((all) => all.map((el) => (el as HTMLTextAreaElement).value))
    )
    .toContain("Stir");
}

test("a Tag and a Cuisine are made from the picker, and an existing one is picked by another case", async ({
  browser,
  aiStack,
}) => {
  const word = `Pick${Date.now().toString(36)}`;
  const recipeName = `${word} Soup`;
  const existingTag = `${word} Smoky BBQ`;
  const newTag = `${word} Grilled`;
  const typedOnly = `${word} Typed only`;
  const newCuisine = `${word} Peruvian`;
  const cookies = await signIn(aiStack.baseURL, MEMBER);
  const recipeId = await seedRecipe(await userIdOf(MEMBER), recipeName, ["leek"], {
    steps: [{ step: "Stir", systemUsed: "metric", order: 0 }],
  });
  const list = (kind: Kind) => queryTrpc<Entry[]>(aiStack.baseURL, cookies, "lists.list", { kind });

  await callTrpc(aiStack.baseURL, cookies, "lists.add", { kind: "tag", name: existingTag });

  const context = await signedInContext(browser, aiStack.baseURL, MEMBER, {
    viewport: { width: 1280, height: 1400 },
  });

  try {
    const page = await context.newPage();

    await openEditor(page, recipeId, recipeName);

    // An existing Tag typed in lowercase is picked, and no Create row is offered for it.
    const tags = page.getByRole("combobox", { name: "Add a tag" });

    await tags.fill(existingTag.toLowerCase());
    await expect(page.getByRole("option", { name: existingTag, exact: true })).toBeVisible();
    await expect(page.getByRole("option", { name: /^Create/ })).toHaveCount(0);
    await page.getByRole("option", { name: existingTag, exact: true }).click();
    await expect(page.getByRole("button", { name: `Remove ${existingTag}` })).toBeVisible();

    // A new Tag is made by its Create row, at once, and picked.
    await tags.fill(newTag);
    await page.getByRole("option", { name: `Create "${newTag}"` }).click();
    await expect(page.getByRole("button", { name: `Remove ${newTag}` })).toBeVisible();
    await expect.poll(async () => (await list("tag")).map((tag) => tag.name)).toContain(newTag);

    // A name typed and left is never made.
    await tags.fill(typedOnly);
    await expect(page.getByRole("option", { name: `Create "${typedOnly}"` })).toBeVisible();
    await tags.press("Escape");

    // Cuisines: an instance Cuisine in another case, then one made here.
    const cuisines = page.getByRole("combobox", { name: "Cuisines" });

    await cuisines.fill("italian");
    await page.getByRole("option", { name: "Italian", exact: true }).click();
    await expect(page.getByRole("button", { name: "Remove Italian" })).toBeVisible();
    await cuisines.fill(newCuisine);
    await page.getByRole("option", { name: `Create "${newCuisine}"` }).click();
    await expect(page.getByRole("button", { name: `Remove ${newCuisine}` })).toBeVisible();

    await page.getByRole("button", { name: "Save Changes" }).click();
    const saved = await waitForRecipe(aiStack.baseURL, cookies, recipeId, (recipe) =>
      recipe.cuisines.some((cuisine) => cuisine.name === newCuisine)
    );

    const byName = (a: string, b: string) => a.localeCompare(b);

    expect(saved.tags.map((tag) => tag.name).sort(byName)).toEqual(
      [existingTag, newTag].sort(byName)
    );
    expect(saved.cuisines.map((cuisine) => cuisine.name).sort(byName)).toEqual(
      ["Italian", newCuisine].sort(byName)
    );

    const tagNames = (await list("tag")).map((tag) => tag.name);
    const cuisineNames = (await list("cuisine")).map((cuisine) => cuisine.name);

    // Saving made nothing: the typed name is no entry, and nothing was made twice.
    expect(tagNames).not.toContain(typedOnly);
    expect(
      tagNames.filter((name) => name.toLowerCase() === existingTag.toLowerCase())
    ).toHaveLength(1);
    expect(cuisineNames.filter((name) => name === "Italian")).toHaveLength(1);
  } finally {
    await context.close();
  }
});

test("a name typed in a picker and never created through its Create row is not made by saving", async ({
  browser,
  aiStack,
}) => {
  const word = `Left${Date.now().toString(36)}`;
  const recipeName = `${word} Stew`;
  const existingTag = `${word} Smoky`;
  const typedTag = `${word} Typed tag`;
  const typedCategory = `${word} Typed category`;
  const cookies = await signIn(aiStack.baseURL, MEMBER);
  const recipeId = await seedRecipe(await userIdOf(MEMBER), recipeName, ["leek"], {
    steps: [{ step: "Stir", systemUsed: "metric", order: 0 }],
  });
  const names = async (kind: Kind) =>
    (await queryTrpc<Entry[]>(aiStack.baseURL, cookies, "lists.list", { kind })).map(
      (entry) => entry.name
    );

  await callTrpc(aiStack.baseURL, cookies, "lists.add", { kind: "tag", name: existingTag });

  const context = await signedInContext(browser, aiStack.baseURL, MEMBER, {
    viewport: { width: 1280, height: 1400 },
  });

  try {
    const page = await context.newPage();

    await openEditor(page, recipeId, recipeName);

    // An existing Tag is picked, so the save has something to store.
    const tags = page.getByRole("combobox", { name: "Add a tag" });

    await tags.fill(existingTag);
    await page.getByRole("option", { name: existingTag, exact: true }).click();
    await expect(page.getByRole("button", { name: `Remove ${existingTag}` })).toBeVisible();

    // A new Tag and a new Category are typed, their Create rows offered, and neither is taken.
    await tags.fill(typedTag);
    await expect(page.getByRole("option", { name: `Create "${typedTag}"` })).toBeVisible();
    await page.getByLabel("Recipe Name").click();

    const categories = page.getByRole("combobox", { name: "Add a category" });

    await categories.fill(typedCategory);
    await expect(page.getByRole("option", { name: `Create "${typedCategory}"` })).toBeVisible();
    await page.getByLabel("Recipe Name").click();

    await page.getByRole("button", { name: "Save Changes" }).click();

    const saved = await waitForRecipe(aiStack.baseURL, cookies, recipeId, (recipe) =>
      recipe.tags.some((tag) => tag.name === existingTag)
    );

    expect(saved.tags.map((tag) => tag.name)).toEqual([existingTag]);
    expect(saved.categories).not.toContain(typedCategory);
    expect(await names("tag")).not.toContain(typedTag);
    expect(await names("category")).not.toContain(typedCategory);
  } finally {
    await context.close();
  }
});

for (const view of ["everyone", "household"] as const) {
  test(`another household's Tag is never offered in the picker under view ${view}`, async ({
    browser,
    aiStack,
  }) => {
    const word = `Their${Date.now().toString(36)}`;
    const recipeName = `${word} Soup`;
    const theirTag = `${word} Smoky`;
    // Household A is the member; household B the owner.
    const recipeId = await seedRecipe(await userIdOf(MEMBER), recipeName, ["leek"], {
      steps: [{ step: "Stir", systemUsed: "metric", order: 0 }],
    });

    await callTrpc(aiStack.baseURL, aiStack.ownerCookies, "lists.add", {
      kind: "tag",
      name: theirTag,
    });
    await callTrpc(aiStack.baseURL, aiStack.ownerCookies, "admin.updateRecipePermissionPolicy", {
      ...DEFAULT_POLICY,
      view,
    });

    const context = await signedInContext(browser, aiStack.baseURL, MEMBER, {
      viewport: { width: 1280, height: 1400 },
    });

    try {
      const page = await context.newPage();

      await openEditor(page, recipeId, recipeName);
      await page.getByRole("combobox", { name: "Add a tag" }).fill(theirTag);
      // The member's own list has no such Tag: only its Create row is offered.
      await expect(page.getByRole("option", { name: `Create "${theirTag}"` })).toBeVisible();
      await expect(page.getByRole("option", { name: theirTag, exact: true })).toHaveCount(0);
    } finally {
      await callTrpc(
        aiStack.baseURL,
        aiStack.ownerCookies,
        "admin.updateRecipePermissionPolicy",
        DEFAULT_POLICY
      );
      await context.close();
    }
  });
}

test("opening the Country list never scrolls the page, which would close it again", async ({
  browser,
  aiStack,
}) => {
  const word = `Open${Date.now().toString(36)}`;
  const recipeName = `${word} Stew`;
  // A country deep in the list, so its row is scrolled into view inside the list.
  const recipeId = await seedRecipe(await userIdOf(MEMBER), recipeName, ["leek"], {
    steps: [{ step: "Stir", systemUsed: "metric", order: 0 }],
    originCountry: "VN",
    originCountryName: "Vietnam",
  });
  const context = await signedInContext(browser, aiStack.baseURL, MEMBER, {
    viewport: { width: 1280, height: 800 },
  });

  try {
    const page = await context.newPage();

    await openEditor(page, recipeId, recipeName);
    const country = page.getByRole("combobox", { name: "Country" });
    const chevron = country
      .locator("xpath=ancestor::*[@data-slot='combo-box'][1]")
      .getByRole("button");

    await expect(country).toHaveValue("Vietnam");

    /** Puts the field's top `top` px into the window, closed and unfocused, and returns scrollY. */
    const place = async (top: number) => {
      await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
      await expect(country).toHaveAttribute("aria-expanded", "false");
      await country.evaluate((field, top) => {
        window.scrollTo(0, window.scrollY + field.getBoundingClientRect().top - top);
      }, top);

      return settled(page, () => page.evaluate(() => window.scrollY));
    };
    /** The list is still open once its enter animation is over, and the page never moved. */
    const staysOpen = async (scrollY: number) => {
      await expect(page.getByRole("listbox")).toBeVisible();
      await expect(page.locator("[data-slot='combo-box-popover']")).not.toHaveAttribute(
        "data-entering"
      );
      await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(resolve)));
      await expect(country).toHaveAttribute("aria-expanded", "true");
      expect(await page.evaluate(() => window.scrollY)).toBe(scrollY);
    };

    /** Holds the list's animations on their first frame, or plays them out, after two frames. */
    const animations = async (to: "hold" | "finish") => {
      await page.evaluate(async (to) => {
        const popover = document.querySelector("[data-slot='combo-box-popover']");

        for (const animation of popover?.getAnimations() ?? []) {
          if (to === "hold") {
            animation.pause();
            animation.currentTime = 0;
          } else {
            animation.finish();
          }
        }
        await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      }, to);
    };

    // By keyboard, with the field in full view.
    const middle = await place(400);

    // Tabbing back from Region, as a keyboard user reaches it.
    await page
      .getByRole("textbox", { name: "Region" })
      .evaluate((region) => (region as HTMLInputElement).focus({ preventScroll: true }));
    await page.keyboard.press("Shift+Tab");
    await expect(country).toBeFocused();
    // Focus opens the list; held on its first enter frame, ArrowDown scrolls the next row into view.
    await expect(page.getByRole("listbox")).toBeVisible();
    await animations("hold");
    await page.keyboard.press("ArrowDown");
    await animations("finish");
    await staysOpen(middle);
    await expect(
      page.locator(`[id="${await country.getAttribute("aria-activedescendant")}"]`)
    ).toBeInViewport();

    // By the chevron of a field half below the window: focusing it would scroll it into view.
    const edge = await place(800 - 28);
    const box = await chevron.boundingBox();

    if (!box) throw new Error("The Country chevron has no box");
    await page.mouse.click(box.x + box.width / 2, Math.min(box.y + box.height / 2, 800 - 4));
    await staysOpen(edge);
  } finally {
    await context.close();
  }
});
