/**
 * What older releases stored that today's code no longer reads, converted at boot so any release
 * updates in one step. One file per conversion, named for the release it upgrades from.
 */
import { oncePerVersion } from "@norish/shared-server/ingredients/seed/catalogue-seed";

import { runOnBoot } from "../run-on-boot";
import { upgradeRecipeImageLayout } from "./before-0-15-5-recipe-images";
import { upgradePromptCopies, upgradeTaggingSettings } from "./before-0-20-settings";
import { upgradeDishColours } from "./before-0-22-dish-colours";
import { upgradeIngredients } from "./before-0-25-ingredients";
import { upgradeOAuthTokens } from "./before-0-26-oauth-tokens";
import { upgradeHouseholdLists } from "./before-0-28-household-lists";
import { upgradeHouseholdNames } from "./before-0-28-household-names";

/** Raised when a release adds an upgrade; an instance runs only the passes newer than its own. */
export const UPGRADES_VERSION = 2;

/** Settings in an older shape, before the config sync drops the fields it does not know. */
export async function upgradeSettingsFromOlderReleases(): Promise<void> {
  await upgradeTaggingSettings();
  await upgradePromptCopies();
}

/** The passes `UPGRADES_VERSION` 1 brought. */
async function upgradeBefore028() {
  const pictures = await upgradeRecipeImageLayout();
  const dishColours = await upgradeDishColours();
  const ingredients = await upgradeIngredients();
  const oauthTokens = await upgradeOAuthTokens();

  return { pictures, dishColours, oauthTokens, ...ingredients };
}

/** Older releases' files and rows, once per `UPGRADES_VERSION`, after the first catalogue seed;
 * the 0.28 list fold at every boot until it is done. */
export async function upgradeDataFromOlderReleases(): Promise<void> {
  await runOnBoot(
    () =>
      oncePerVersion("upgradesVersion", UPGRADES_VERSION, {
        // Each pass runs once, on an instance below the version that added it.
        pass: async (from) => ({
          ...(from < 1 ? await upgradeBefore028() : { rows: 0, links: 0 }),
          householdNames: await upgradeHouseholdNames(),
        }),
        changed: ({ rows, links }) => rows + links > 0,
        done: "Upgraded data from older releases",
      }),
    {
      skipped: "Data from older releases already upgraded",
      failed: "Upgrading data from older releases failed",
    }
  );
  // Every boot until no name waits for its fold, whatever the steps above did: until then a
  // waiting name matches no filter or write by its fold.
  await runOnBoot(upgradeHouseholdLists, {
    skipped: "No list names from before 0.28 wait for their fold",
    failed: "Folding list names from before 0.28 failed",
  });
}
