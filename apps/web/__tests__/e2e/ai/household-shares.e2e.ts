// Household Shares across three readers: one household invites, the other's member sees that
// only their admin can accept, the admin accepts, both households see it live, and either ends it.
import { randomUUID } from "node:crypto";
import type { BrowserContext, Page } from "@playwright/test";
import { devices } from "@playwright/test";

import type { SessionCookies } from "../harness/auth";
import type { ThrowawayUser } from "./admin-users-support";
import { closeAndDelete } from "../harness/accounts";
import { settingsCard as card, joinWithCode, signedInContext, signIn } from "../harness/auth";
import { callTrpc } from "../harness/trpc";
import { signUpThrowawayUser } from "./admin-users-support";
import { expect, test } from "./fixture";

const HOUSEHOLD_SETTINGS = "/settings/household";

async function householdNameOf(baseURL: string, cookies: SessionCookies): Promise<string> {
  const { household } = await callTrpc<{ household: { name: string } }>(
    baseURL,
    cookies,
    "households.get"
  );

  return household.name;
}

/** The sharing admin makes an invite from the household page; answers its link. */
async function createInvite(page: Page): Promise<string> {
  await page.getByTestId("household-share-create").click();
  await page.getByTestId("household-share-create-invite").click();
  const link = page.getByTestId("household-share-invite-url");

  await expect(link).toHaveValue(/\/invite\/[\w-]{43}$/);
  const url = await link.inputValue();

  await page.getByRole("button", { name: "Done" }).click();

  return url;
}

const sharedWith = (page: Page) => card(page, "Shared with");
const sharedWithUs = (page: Page) => card(page, "Shared with us");

test("one household invites, the other's admin accepts, both see the share, and either ends it", async ({
  browser,
  aiStack,
}) => {
  const tag = randomUUID().slice(0, 8);
  const users: ThrowawayUser[] = [];
  const contexts: BrowserContext[] = [];
  const signedIn = async (role: string) => {
    const user = await signUpThrowawayUser(aiStack, {
      email: `shares-${role}-${tag}@norish.test`,
      password: `shares-${role}-${tag}-password`,
      name: `Shares ${role} ${tag}`,
    });

    users.push(user);
    const context = await signedInContext(browser, aiStack.baseURL, user);

    contexts.push(context);

    return { user, page: await context.newPage(), cookies: await signIn(aiStack.baseURL, user) };
  };

  try {
    const sharer = await signedIn("sharer");
    const receiver = await signedIn("receiver");
    const member = await signedIn("member");

    // The receiving household has an admin and a member.
    await receiver.page.goto(HOUSEHOLD_SETTINGS);
    await card(receiver.page, "Join code")
      .getByRole("button", { name: "Generate join code" })
      .click();
    const code = card(receiver.page, "Join code").locator("input");

    await expect(code).toHaveValue(/^\d{6}$/);
    await member.page.goto(HOUSEHOLD_SETTINGS);
    await joinWithCode(member.page, await code.inputValue());
    await expect(card(member.page, "Members")).toContainText(receiver.user.name);

    const sharingName = await householdNameOf(aiStack.baseURL, sharer.cookies);
    const receivingName = await householdNameOf(aiStack.baseURL, receiver.cookies);

    // The sharing admin makes an invite; it waits in their list.
    await sharer.page.goto(HOUSEHOLD_SETTINGS);
    await expect(sharedWith(sharer.page)).toContainText("Not shared with any household");
    const url = await createInvite(sharer.page);

    await expect(sharer.page.getByTestId("household-share-given")).toContainText("Invite link");

    // Signed out, the invite asks for a sign-in first.
    const stranger = await browser.newContext({ baseURL: aiStack.baseURL });

    contexts.push(stranger);
    const strangerPage = await stranger.newPage();

    await strangerPage.goto(url);
    await expect(strangerPage).toHaveURL(/\/login/);
    await expect(strangerPage.getByTestId("open-in-app")).toHaveCount(0);

    // A phone signed out on the web gets the app at the sign-in, and nothing of the invite.
    const phone = await browser.newContext({ ...devices["iPhone 13"], baseURL: aiStack.baseURL });

    contexts.push(phone);
    const phonePage = await phone.newPage();
    const invitePath = new URL(url).pathname.slice(1);

    await phonePage.goto(url);
    await expect(phonePage).toHaveURL(/\/login/);
    await expect(phonePage.getByTestId("open-in-app")).toHaveAttribute(
      "href",
      `norish://${invitePath}?server=${encodeURIComponent(new URL(aiStack.baseURL).origin)}`
    );
    await expect(phonePage.getByText("Sign in to open this invite")).toBeVisible();
    await expect(phonePage.getByText(sharingName)).toHaveCount(0);

    // A member sees who shares what, and that only their admin can accept.
    await member.page.goto(url);
    await expect(member.page.getByTestId("share-invite")).toContainText(sharingName);
    await expect(member.page.getByTestId("share-invite-admin-only")).toContainText(
      receiver.user.name
    );
    await expect(member.page.getByTestId("share-invite-accept")).toBeDisabled();
    await member.page.goto(HOUSEHOLD_SETTINGS);

    // The sharing household cannot take its own invite.
    const own = await sharer.page.context().newPage();

    await own.goto(url);
    await expect(own.getByTestId("share-invite-refused")).toHaveText(
      "This invite is from your own household."
    );
    await own.close();

    // The admin accepts; every open household page hears it.
    await receiver.page.goto(url);
    await expect(receiver.page.getByTestId("share-invite")).toContainText(
      `wants to share with ${receivingName}`
    );
    await receiver.page.getByTestId("share-invite-accept").click();
    await expect(receiver.page).toHaveURL(new RegExp(`${HOUSEHOLD_SETTINGS}$`));
    await expect(receiver.page.getByTestId("household-share-received")).toContainText(sharingName);
    await expect(member.page.getByTestId("household-share-received")).toContainText(sharingName);
    await expect(sharer.page.getByTestId("household-share-given")).toContainText(receivingName);
    // Under the Everyone policy, where every household sees the recipes, only the plan is shared.
    await expect(sharer.page.getByTestId("household-share-given")).toContainText(
      "Meal plan · Until"
    );

    // The link worked once.
    await member.page.goto(url);
    await expect(member.page.getByTestId("share-invite-refused")).toHaveText(
      "This invite has already been used."
    );
    await member.page.goto(HOUSEHOLD_SETTINGS);

    // A member only looks: no End share.
    await member.page.getByTestId("household-share-received").click();
    await expect(member.page.getByRole("button", { name: "Done" })).toBeVisible();
    await expect(member.page.getByTestId("household-share-end")).toHaveCount(0);
    await member.page.getByRole("button", { name: "Done" }).click();

    // The receiving admin ends it: it leaves both lists.
    await receiver.page.getByTestId("household-share-received").click();
    await receiver.page.getByTestId("household-share-end").click();
    await receiver.page.getByTestId("household-share-end-confirm").click();
    await expect(sharedWithUs(receiver.page)).toContainText("No household shares with you");
    await expect(sharedWithUs(member.page)).toContainText("No household shares with you");
    await expect(sharedWith(sharer.page)).toContainText("Not shared with any household");

    // A second share, ended this time by the sharing admin.
    const again = await createInvite(sharer.page);

    await receiver.page.goto(again);
    await receiver.page.getByTestId("share-invite-accept").click();
    await expect(receiver.page.getByTestId("household-share-received")).toContainText(sharingName);
    await sharer.page.getByTestId("household-share-given").click();
    await sharer.page.getByRole("button", { name: "End share" }).click();
    await sharer.page.getByTestId("household-share-end-confirm").click();
    await expect(sharedWith(sharer.page)).toContainText("Not shared with any household");
    await expect(sharedWithUs(receiver.page)).toContainText("No household shares with you");
  } finally {
    await closeAndDelete(contexts, users);
  }
});
