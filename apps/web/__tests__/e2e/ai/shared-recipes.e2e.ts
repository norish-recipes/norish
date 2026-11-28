// A recipe Household Share under the Household policy (ADR-0045): the receiving household finds the
// sharing household's recipe in its Library marked with that household's name, saves its own
// copy from the recipe page, and the shared recipe leaves live when the share ends: from every
// Library page it was held on and the way back to one, and a shared cookbook can't be changed.
import { randomUUID } from "node:crypto";
import type { BrowserContext, Page } from "@playwright/test";

import type { SessionCookies } from "../harness/auth";
import type { ThrowawayUser } from "./admin-users-support";
import { closeAndDelete } from "../harness/accounts";
import { signedInContext, signIn } from "../harness/auth";
import { createRecipe } from "../harness/recipes";
import { callTrpc } from "../harness/trpc";
import { seedHousehold, signUpThrowawayUser } from "./admin-users-support";
import { expect, test } from "./fixture";

const DEFAULT_POLICY = { view: "everyone", edit: "household", delete: "household" };

type Share = { id: string; version: number };

async function householdOf(baseURL: string, cookies: SessionCookies) {
  const { household } = await callTrpc<{
    household: { id: string; version: number; joinCode?: string | null };
  }>(baseURL, cookies, "households.get");

  return household;
}

/** `from`'s household shares its recipes with `to`'s, accepted by `to`. */
async function shareRecipes(baseURL: string, from: SessionCookies, to: SessionCookies) {
  const { url } = await callTrpc<{ url: string }>(baseURL, from, "householdShares.create", {
    recipes: true,
    mealPlan: false,
    expiresIn: "1week",
  });

  await callTrpc(baseURL, to, "householdShares.accept", { token: url.split("/").at(-1) });
}

async function householdNameOf(baseURL: string, cookies: SessionCookies): Promise<string> {
  const { household } = await callTrpc<{ household: { name: string } }>(
    baseURL,
    cookies,
    "households.get"
  );

  return household.name;
}

/** The Library searched for `word`, as its reader sees it. */
async function library(page: Page, word: string): Promise<void> {
  await page.goto("/");
  await page.locator("#search-input").fill(word);
}

const recipeCards = (page: Page, name: string) =>
  page.locator("[data-recipe-card]").filter({ hasText: name });

test("a shared recipe shows in the receiving Library, is saved, and goes when the share ends", async ({
  browser,
  aiStack,
}) => {
  const tag = randomUUID().slice(0, 8);
  const word = `Shared${tag}`;
  const name = `${word} Goulash`;
  const users: ThrowawayUser[] = [];
  const contexts: BrowserContext[] = [];
  const household = async (role: string) => {
    const user = await signUpThrowawayUser(aiStack, {
      email: `shared-${role}-${tag}@norish.test`,
      password: `shared-${role}-${tag}-password`,
      name: `Shared ${role} ${tag}`,
    });

    users.push(user);
    const context = await signedInContext(browser, aiStack.baseURL, user);

    contexts.push(context);

    return { page: await context.newPage(), cookies: await signIn(aiStack.baseURL, user) };
  };

  try {
    await callTrpc(aiStack.baseURL, aiStack.ownerCookies, "admin.updateRecipePermissionPolicy", {
      ...DEFAULT_POLICY,
      view: "household",
    });
    const sharer = await household("sharer");
    const receiver = await household("receiver");
    const sharingName = await householdNameOf(aiStack.baseURL, sharer.cookies);
    const sharedBy = `Shared by ${sharingName}`;

    const recipeId = await createRecipe(aiStack.baseURL, sharer.cookies, name, ["paprika"]);
    const { id: cookbookId } = await callTrpc<{ id: string }>(
      aiStack.baseURL,
      sharer.cookies,
      "cookbooks.create",
      { id: randomUUID(), title: `${word} Roasts`, recipeIds: [recipeId] }
    );
    await createRecipe(aiStack.baseURL, receiver.cookies, `${word} Ours`, ["leek"]);

    // Without a share the Household policy shows the receiving household only its own.
    await library(receiver.page, word);
    await expect(recipeCards(receiver.page, `${word} Ours`)).toBeVisible();
    await expect(recipeCards(receiver.page, name)).toHaveCount(0);

    const { url } = await callTrpc<{ url: string }>(
      aiStack.baseURL,
      sharer.cookies,
      "householdShares.create",
      { recipes: true, mealPlan: false, expiresIn: "1week" }
    );

    await callTrpc(aiStack.baseURL, receiver.cookies, "householdShares.accept", {
      token: url.split("/").at(-1),
    });
    const {
      given: [share],
    } = await callTrpc<{ given: Share[] }>(aiStack.baseURL, sharer.cookies, "householdShares.list");

    // The shared recipe shows in place, marked with the sharing household's name.
    await library(receiver.page, word);
    const shared = recipeCards(receiver.page, name);

    await expect(shared).toHaveCount(1);
    await expect(shared.getByRole("img", { name: sharedBy })).toBeVisible();

    // Its page is read-only: no heart, no rating; Save gives the household its own copy.
    await shared.click();
    await expect(receiver.page).toHaveURL(/\/recipes\/[\w-]+/);
    const originalUrl = receiver.page.url();

    await expect(receiver.page.getByRole("img", { name: sharedBy }).first()).toBeVisible();
    await expect(receiver.page.getByRole("button", { name: "Add to favorites" })).toHaveCount(0);
    await receiver.page.getByRole("button", { name: "Save", exact: true }).click();
    const open = receiver.page.getByRole("button", { name: "Open copy" });

    await expect(open).toBeVisible();
    await receiver.page.reload();
    await expect(open).toBeVisible();
    await open.click();
    await expect(receiver.page).not.toHaveURL(originalUrl);
    await expect(receiver.page.getByRole("heading", { name }).first()).toBeVisible();
    await expect(receiver.page.getByRole("img", { name: sharedBy })).toHaveCount(0);

    // The Library holds both: the shared recipe and the household's own copy, searched and not.
    await library(receiver.page, word);
    await expect(recipeCards(receiver.page, name)).toHaveCount(2);
    await receiver.page.locator("#search-input").fill("");
    await expect(recipeCards(receiver.page, name)).toHaveCount(2);
    await receiver.page.locator("#search-input").fill(word);
    await expect(recipeCards(receiver.page, name)).toHaveCount(2);

    // The shared cookbook names its household and offers nothing that changes it.
    const cookbookPage = await receiver.page.context().newPage();

    await cookbookPage.goto(`/cookbooks/${cookbookId}`);
    await expect(recipeCards(cookbookPage, name)).toHaveCount(1);
    await expect(cookbookPage.getByRole("img", { name: sharedBy }).first()).toBeVisible();
    await expect(cookbookPage.getByText("Remove from cookbook")).toHaveCount(0);
    await expect(cookbookPage.getByPlaceholder("Search recipes...")).toBeVisible();

    // An open page of the shared recipe beside it, as another tab.
    const sharedPage = await receiver.page.context().newPage();

    await sharedPage.goto(originalUrl);
    await expect(sharedPage.getByRole("img", { name: sharedBy }).first()).toBeVisible();

    // The sharing admin ends the share: the shared recipe leaves live; the copy stays.
    await callTrpc(aiStack.baseURL, sharer.cookies, "householdShares.end", {
      id: share!.id,
      version: share!.version,
    });
    await expect(recipeCards(receiver.page, name)).toHaveCount(1);
    await expect(receiver.page.getByRole("img", { name: sharedBy })).toHaveCount(0);
    await expect(sharedPage.getByText("Recipe Not Found")).toBeVisible();
    await expect(recipeCards(cookbookPage, name)).toHaveCount(0);

    // The unsearched Library held before the end, and the way back to it, show none of it.
    await receiver.page.locator("#search-input").fill("");
    await expect(recipeCards(receiver.page, name)).toHaveCount(1);
    await expect(receiver.page.getByRole("img", { name: sharedBy })).toHaveCount(0);
    await recipeCards(receiver.page, name).click();
    await expect(receiver.page).toHaveURL(/\/recipes\/[\w-]+/);
    await receiver.page.goBack();
    await expect(recipeCards(receiver.page, name)).toHaveCount(1);
    await expect(receiver.page.getByRole("img", { name: sharedBy })).toHaveCount(0);
  } finally {
    await callTrpc(
      aiStack.baseURL,
      aiStack.ownerCookies,
      "admin.updateRecipePermissionPolicy",
      DEFAULT_POLICY
    );
    await closeAndDelete(contexts, users);
  }
});

test("recipes that move with their Owner leave a household that sees only the old one, and stay for one seeing both", async ({
  browser,
  aiStack,
}) => {
  const tag = randomUUID().slice(0, 8);
  const word = `Moved${tag}`;
  const name = `${word} Stew`;
  const users: ThrowawayUser[] = [];
  const contexts: BrowserContext[] = [];
  const account = async (role: string) => {
    const user = await signUpThrowawayUser(aiStack, {
      email: `moved-${role}-${tag}@norish.test`,
      password: `moved-${role}-${tag}-password`,
      name: `Moved ${role} ${tag}`,
    });

    users.push(user);
    const context = await signedInContext(browser, aiStack.baseURL, user);

    contexts.push(context);

    return { user, page: await context.newPage(), cookies: await signIn(aiStack.baseURL, user) };
  };

  try {
    await callTrpc(aiStack.baseURL, aiStack.ownerCookies, "admin.updateRecipePermissionPolicy", {
      ...DEFAULT_POLICY,
      view: "household",
    });
    const admin = await account("admin");
    const owner = await account("owner");
    const oldOnly = await account("old-only");
    const both = await account("both");
    const joined = await account("joined");

    // The Owner's household shares with one reader's; they leave, taking their recipe and cookbook.
    await seedHousehold(`Moved ${tag}`, admin.user.id, [admin.user.id, owner.user.id]);
    await shareRecipes(aiStack.baseURL, admin.cookies, oldOnly.cookies);
    await createRecipe(aiStack.baseURL, owner.cookies, name, ["leek"]);
    const { id: cookbookId } = await callTrpc<{ id: string }>(
      aiStack.baseURL,
      owner.cookies,
      "cookbooks.create",
      { id: randomUUID(), title: `${word} Book`, recipeIds: [] }
    );

    await library(oldOnly.page, word);
    await expect(recipeCards(oldOnly.page, name)).toHaveCount(1);
    const cookbookPage = await oldOnly.page.context().newPage();

    await cookbookPage.goto(`/cookbooks/${cookbookId}`);
    await expect(cookbookPage.getByText(`${word} Book`).first()).toBeVisible();

    const { household: left } = await callTrpc<{
      household: { id: string; users: { id: string; version: number }[] };
    }>(aiStack.baseURL, owner.cookies, "households.get");

    // A leave names the member's own version.
    await callTrpc(aiStack.baseURL, owner.cookies, "households.leave", {
      householdId: left.id,
      version: left.users.find((user) => user.id === owner.user.id)!.version,
    });
    // The leave runs after its answer.
    await expect
      .poll(async () => (await householdOf(aiStack.baseURL, owner.cookies)).id)
      .not.toBe(left.id);
    await expect(recipeCards(oldOnly.page, name)).toHaveCount(0);
    await expect(cookbookPage.getByText(`${word} Book`)).toHaveCount(0);

    // Now alone, the Owner shares with a reader who also receives the household they then join.
    await shareRecipes(aiStack.baseURL, owner.cookies, both.cookies);
    await shareRecipes(aiStack.baseURL, joined.cookies, both.cookies);
    await library(both.page, word);
    await expect(recipeCards(both.page, name)).toHaveCount(1);

    const target = await householdOf(aiStack.baseURL, joined.cookies);

    await callTrpc(aiStack.baseURL, joined.cookies, "households.regenerateCode", {
      householdId: target.id,
      version: target.version,
    });
    const code = (await householdOf(aiStack.baseURL, joined.cookies)).joinCode!;

    await callTrpc(aiStack.baseURL, owner.cookies, "households.join", { code });
    await expect
      .poll(async () => (await householdOf(aiStack.baseURL, owner.cookies)).id)
      .toBe(target.id);
    // Once the merge has landed the recipe stays, marked now with the joined household's name.
    const sharedBy = `Shared by ${await householdNameOf(aiStack.baseURL, joined.cookies)}`;

    await expect(recipeCards(both.page, name).getByRole("img", { name: sharedBy })).toBeVisible();
    await expect(recipeCards(both.page, name)).toHaveCount(1);
    await both.page.reload();
    await expect(recipeCards(both.page, name)).toHaveCount(1);
  } finally {
    await callTrpc(
      aiStack.baseURL,
      aiStack.ownerCookies,
      "admin.updateRecipePermissionPolicy",
      DEFAULT_POLICY
    );
    await closeAndDelete(contexts, users);
  }
});
