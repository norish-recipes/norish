/**
 * Import Adjustments through the real stack: a person turns them on in
 * Account settings, imports a recipe, and the queued worker saves it with a
 * plain title, from one `import-adjustment` request to the fake provider, and
 * shown in their measurement system.
 *
 * A throwaway account keeps the adjustments off the other specs' imports.
 */
import { randomUUID } from "node:crypto";
import type { BrowserContext } from "@playwright/test";

import type { ThrowawayUser } from "./admin-users-support";
import { closeAndDelete } from "../harness/accounts";
import { signedInContext, signIn } from "../harness/auth";
import { callTrpc, submitMutation } from "../harness/trpc";
import { signUpThrowawayUser } from "./admin-users-support";
import { expect, test } from "./fixture";
import { submitPasteImport } from "./import-support";
import { setAutomaticEnrichment } from "./recipe-enrichment-support";

/** Where to write the docs screenshot of the card, when set. */
const SHOTS = process.env.IMPORT_ADJUSTMENTS_SHOTS;

const IMPORTED = {
  name: "Authentic Japanese Katsudon (Easy!)",
  description: "A deterministic recipe returned for the extraction call.",
  notes: null,
  recipeYield: 2,
  prepTime: null,
  cookTime: null,
  totalTime: null,
  sourceSystem: "us",
  recipeIngredient: {
    metric: ["450 g pork loin", "480 ml cooked rice"],
    us: ["1 lb pork loin", "2 cups cooked rice"],
  },
  recipeInstructions: {
    metric: ["Fry the pork at 175°C.", "Serve over 480 ml of rice."],
    us: ["Fry the pork at 350°F.", "Serve over 2 cups of rice."],
  },
  keywords: null,
  allergyIndications: [],
  videoUrl: null,
  categories: ["Dinner"],
  nutrition: { calories: null, fat: null, carbs: null, protein: null },
};

test("an import saves with the plain title and in the measurement system the person chose", async ({
  browser,
  aiStack,
}) => {
  const tag = randomUUID().slice(0, 8);
  const users: ThrowawayUser[] = [];
  const contexts: BrowserContext[] = [];

  await setAutomaticEnrichment(aiStack, {});

  try {
    const user = await signUpThrowawayUser(aiStack, {
      email: `import-adjustments-${tag}@norish.test`,
      password: `import-adjustments-${tag}-password`,
      name: `Import Adjustments ${tag}`,
    });

    users.push(user);
    const cookies = await signIn(aiStack.baseURL, user);
    const { user: profile } = await callTrpc<{ user: { version: number } }>(
      aiStack.baseURL,
      cookies,
      "user.get"
    );

    await callTrpc(aiStack.baseURL, cookies, "user.updatePreferences", {
      version: profile.version,
      preferences: { measurementSystem: "metric" },
    });

    const context = await signedInContext(browser, aiStack.baseURL, user);

    contexts.push(context);
    const page = await context.newPage();

    await page.goto("/settings/account");

    const simplify = page.getByRole("switch", { name: "Simplify titles" });
    const convert = page.getByRole("switch", { name: "Convert units" });

    await expect(page.getByRole("switch", { name: "Translate" })).not.toBeChecked();

    await submitMutation(page, "user.updatePreferences", () => simplify.press("Space"));
    await expect(simplify).toBeChecked();
    await submitMutation(page, "user.updatePreferences", () => convert.press("Space"));
    await expect(convert).toBeChecked();
    await expect(convert).toBeEnabled();

    if (SHOTS) {
      await convert.blur();
      // The switch's colour eases in after the save settles.
      await page.waitForTimeout(600);
      await page
        .getByText("Import adjustments", { exact: true })
        .locator(
          "xpath=ancestor::*[contains(concat(' ', normalize-space(@class), ' '), ' card ')][1]"
        )
        .screenshot({ path: `${SHOTS}/import-adjustments.png` });
    }

    // The extraction answers first, then the adjustment.
    aiStack.ai.control.reset();
    aiStack.ai.control.enqueue(
      { kind: "success", content: JSON.stringify(IMPORTED) },
      {
        kind: "success",
        content: JSON.stringify({
          title: "Katsudon",
          description: null,
          notes: null,
          ingredients: [],
          steps: [],
        }),
      }
    );

    await page.goto("/");
    await submitPasteImport(
      page,
      "Please infer a recipe from this note — the harness supplies it."
    );

    const heading = page.getByRole("heading", { name: "Katsudon", exact: true, level: 3 });

    await expect(async () => {
      await page.reload();
      await expect(heading).toBeVisible({ timeout: 3_000 });
    }).toPass({ timeout: 60_000, intervals: [1_000, 2_000, 5_000] });

    const adjustment = aiStack.ai.control.requests
      .map((request) => JSON.stringify(request.body))
      .find((body) => body.includes("simplify-title"));

    expect(adjustment).toContain(IMPORTED.name);
    // A title alone is simplified: the lines and steps are not sent.
    expect(adjustment).not.toContain("pork loin");

    await heading.click();
    await expect(page).toHaveURL(/\/recipes\/[^/]+$/);

    // `.first()`: the recipe renders in both the desktop and mobile layouts.
    await expect(page.getByText("Fry the pork at 175°C.").first()).toBeVisible({
      timeout: 15_000,
    });
    await expect(page.getByText("Fry the pork at 350°F.")).toHaveCount(0);
  } finally {
    await closeAndDelete(contexts, users);
  }
});
