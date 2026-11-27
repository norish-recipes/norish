/**
 * Saving from a Share Link, end to end: a reader signed in from another household saves the
 * shared recipe, then the same link opens their household's copy, also after a fresh load.
 */
import { signedInContext, signIn } from "../harness/auth";
import { readRecipe } from "../harness/recipes";
import { callTrpc } from "../harness/trpc";
import { seedRecipe } from "./cookbooks-support";
import { expect, MEMBER, test } from "./fixture";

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
  const reader = await signedInContext(browser, aiStack.baseURL, MEMBER);
  let copyId: string | null = null;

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

    await open.click();
    await expect(shared).toHaveURL(/\/recipes\/[0-9a-f-]{36}$/);
    copyId = shared.url().split("/").pop() ?? null;
    expect(copyId).not.toBe(recipeId);
    await expect(shared.getByText(name).first()).toBeVisible();
  } finally {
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
