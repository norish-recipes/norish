/**
 * The AI & processing sections: a row says what it needs and its button goes there, the open
 * section is in the URL, and one section's save leaves another's settings alone.
 */
import { callTrpc, queryTrpc, submitMutation } from "../harness/trpc";
import { expect, test } from "./fixture";
import { updateAIConfig } from "./recipe-enrichment-support";

test("a row's button goes to the section it needs, and the link survives a reload", async ({
  aiStack,
  page,
}) => {
  await updateAIConfig(aiStack, { enabled: true, alwaysUseAI: false });
  await callTrpc(aiStack.baseURL, aiStack.ownerCookies, "admin.updateTranscriptionConfig", {
    provider: "disabled",
  });

  await page.goto("/settings/admin");
  const imports = page.getByRole("button", { name: /^Recipe imports/ });
  const transcription = page.getByRole("button", { name: /^Transcription/ });

  const groups = page
    .locator("section")
    .filter({ has: page.getByRole("heading", { name: /^(Connections|What AI does|Advanced)$/ }) });
  const rows = [
    ["Connections", "AI provider", "Transcription", "Image generation", "Decision model"],
    ["What AI does", "Recipe imports", "Recipe details", "Ingredient catalogue"],
    ["Advanced", "Prompts"],
  ];

  await expect(groups).toHaveCount(rows.length);
  for (const [index, [heading, ...titles]] of rows.entries()) {
    const group = groups.nth(index);

    await expect(group.getByRole("heading", { name: heading })).toBeVisible();
    await expect(group.locator('[data-slot="accordion-trigger"]')).toHaveText(
      titles.map((title) => new RegExp(`^${title}`))
    );
  }

  await expect(imports).toContainText("Needs transcription");
  await imports.click();
  const form = page.locator(`[id="${await imports.getAttribute("aria-controls")}"]`);

  await submitMutation(page, "admin.updateAIConfig", async () => {
    await form.getByRole("switch", { name: "Always use AI importing" }).press("Space");
    await form.getByRole("button", { name: "Save", exact: true }).click();
  });
  const stored = await queryTrpc<{ ai_config: { alwaysUseAI: boolean; enabled: boolean } }>(
    aiStack.baseURL,
    aiStack.ownerCookies,
    "admin.getAllConfigs",
    {}
  );

  expect(stored.ai_config).toMatchObject({ alwaysUseAI: true, enabled: true });

  await page.getByRole("button", { name: "Set up transcription" }).click();
  await expect(transcription).toHaveAttribute("aria-expanded", "true");
  await expect(page).toHaveURL(/\/settings\/admin#transcription$/);

  await page.reload();
  await expect(transcription).toHaveAttribute("aria-expanded", "true");
  await expect(transcription).toBeInViewport();

  await updateAIConfig(aiStack, { alwaysUseAI: false });
});
