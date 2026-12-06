// The household settings tab across two readers: a household of one, joined by code, renamed, a
// member removed, left, and admin handed over. Every account is always in exactly one household.
import { randomUUID } from "node:crypto";
import type { BrowserContext, Locator, Page } from "@playwright/test";

import type { SessionCookies } from "../harness/auth";
import type { ThrowawayUser } from "./admin-users-support";
import { closeAndDelete } from "../harness/accounts";
import { settingsCard as card, joinWithCode, signedInContext, signIn } from "../harness/auth";
import { callTrpc } from "../harness/trpc";
import { signUpThrowawayUser } from "./admin-users-support";
import { expect, test } from "./fixture";

const HOUSEHOLD_SETTINGS = "/settings/household";

function memberRow(page: Page, name: string): Locator {
  return card(page, "Members").getByRole("row").filter({ hasText: name });
}

/** The reader's household is just them: its own card, no members list, and a way to join another. */
async function expectHouseholdOfOne(page: Page): Promise<void> {
  await expect(page.getByText("Your household (just you)")).toBeVisible();
  await expect(card(page, "Join household")).toBeVisible();
  await expect(card(page, "Members")).toBeHidden();
  await expect(page.getByRole("button", { name: "Leave household" })).toBeHidden();
}

/** A fresh code from the admin's card: each one admits a single join. */
async function generateCode(adminPage: Page): Promise<string> {
  await card(adminPage, "Join code").getByRole("button", { name: "Generate join code" }).click();
  const codeField = card(adminPage, "Join code").locator("input");

  await expect(codeField).toHaveValue(/^\d{6}$/);

  return await codeField.inputValue();
}

async function householdIdOf(baseURL: string, cookies: SessionCookies): Promise<string> {
  const { household } = await callTrpc<{ household: { id: string } }>(
    baseURL,
    cookies,
    "households.get"
  );

  return household.id;
}

test("a new account is a household of one, joined by code, renamed live, removed into a new one, left, and admin handed over", async ({
  browser,
  aiStack,
}) => {
  const tag = randomUUID().slice(0, 8);
  // Each user and context is recorded as it is made, so `finally` removes whatever exists.
  const users: ThrowawayUser[] = [];
  const contexts: BrowserContext[] = [];
  const signedIn = async (role: string) => {
    const user = await signUpThrowawayUser(aiStack, {
      email: `household-${role}-${tag}@norish.test`,
      password: `household-${role}-${tag}-password`,
      name: `Household ${role} ${tag}`,
    });

    users.push(user);
    const context = await signedInContext(browser, aiStack.baseURL, user);

    contexts.push(context);

    return {
      user,
      page: await context.newPage(),
      cookies: await signIn(aiStack.baseURL, user),
    };
  };

  try {
    const { user: admin, page: adminPage } = await signedIn("admin");
    const { user: member, page: memberPage, cookies: memberCookies } = await signedIn("member");

    // A new account lands in a household of one, whose admin can show its join code.
    await adminPage.goto(HOUSEHOLD_SETTINGS);
    await expectHouseholdOfOne(adminPage);

    // The member opens the tab from the bar, sees their own household of one, and joins.
    await memberPage.goto("/settings/account");
    await memberPage.getByRole("tab", { name: "Household" }).click();
    await expect(memberPage).toHaveURL(new RegExp(`${HOUSEHOLD_SETTINGS}$`));
    await expectHouseholdOfOne(memberPage);

    const ownHousehold = await householdIdOf(aiStack.baseURL, memberCookies);

    await joinWithCode(memberPage, await generateCode(adminPage));
    await expect(memberRow(memberPage, admin.name)).toBeVisible();
    await expect(memberRow(memberPage, member.name)).toBeVisible();
    await expect(memberRow(adminPage, member.name)).toBeVisible();

    // At phone width the members table fits, its actions in reach without scrolling sideways.
    const desktop = adminPage.viewportSize();

    await adminPage.setViewportSize({ width: 390, height: 844 });
    const kick = memberRow(adminPage, member.name).getByRole("button", { name: "Kick" });

    await kick.scrollIntoViewIfNeeded();
    await expect(kick).toBeInViewport({ ratio: 1 });
    expect(
      await card(adminPage, "Members")
        .locator("table")
        .evaluate((table) => {
          const frame = table.parentElement ?? table;

          return [
            frame.scrollWidth - frame.clientWidth,
            document.documentElement.scrollWidth - innerWidth,
          ];
        })
    ).toEqual([0, 0]);
    if (desktop) await adminPage.setViewportSize(desktop);

    // The admin renames the household: the new name shows without a reload, on the member's
    // open page too.
    const renamed = `Kitchen ${tag}`;

    await adminPage.getByTestId("household-name-input").fill(renamed);
    await adminPage.getByRole("button", { name: "Save" }).click();
    await expect(adminPage.getByRole("heading", { name: renamed, exact: true })).toBeVisible();
    await expect(memberPage.getByRole("heading", { name: renamed, exact: true })).toBeVisible();

    const shared = await householdIdOf(aiStack.baseURL, memberCookies);

    expect(shared).not.toBe(ownHousehold);

    // The admin removes the member, who lands in a new household of one of their own.
    await memberRow(adminPage, member.name).getByRole("button", { name: "Kick" }).click();
    await adminPage.getByRole("dialog").getByRole("button", { name: "Kick user" }).click();
    await expect(memberRow(adminPage, member.name)).toBeHidden();
    await expectHouseholdOfOne(memberPage);

    const afterRemoval = await householdIdOf(aiStack.baseURL, memberCookies);

    expect(afterRemoval).not.toBe(shared);
    expect(afterRemoval).not.toBe(ownHousehold);

    // A member who leaves lands in a household of one too, and the admin loses them.
    await joinWithCode(memberPage, await generateCode(adminPage));
    await expect(memberRow(memberPage, admin.name)).toBeVisible();
    await expect(memberRow(adminPage, member.name)).toBeVisible();
    await memberPage.getByRole("button", { name: "Leave household" }).click();
    await memberPage.getByRole("dialog").getByRole("button", { name: "Leave household" }).click();
    await expectHouseholdOfOne(memberPage);
    await expect(memberRow(adminPage, member.name)).toBeHidden();
    expect(await householdIdOf(aiStack.baseURL, memberCookies)).not.toBe(shared);

    // The admin hands the role to a rejoined member; the toast names them in real text.
    await joinWithCode(memberPage, await generateCode(adminPage));
    await expect(memberRow(adminPage, member.name)).toBeVisible();
    await memberRow(adminPage, member.name).getByRole("button", { name: "Make admin" }).click();
    await adminPage.getByRole("dialog").getByRole("button", { name: "Transfer admin" }).click();
    await expect(adminPage.getByText(`Transferred admin to ${member.name}`)).toBeVisible();
    await expect(memberRow(memberPage, member.name)).toContainText("Admin");
    await expect(
      memberRow(memberPage, admin.name).getByRole("button", { name: "Kick" })
    ).toBeVisible();
  } finally {
    await closeAndDelete(contexts, users);
  }
});
