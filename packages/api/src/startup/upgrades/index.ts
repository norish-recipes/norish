/**
 * What older releases stored that today's code no longer reads, converted at boot so any release
 * updates in one step. One file per conversion, named for the release it upgrades from.
 */
import {
  oncePerVersion,
  readIngredientSeedState,
  SEED_CORRECTIONS_VERSION,
} from "@norish/shared-server/ingredients/seed/catalogue-seed";
import { JUNK_SEED_VERSION } from "@norish/shared-server/ingredients/seed/junk-pile";

import { runOnBoot } from "../run-on-boot";
import { upgradeRecipeImageLayout } from "./before-0-15-5-recipe-images";
import { upgradePromptCopies, upgradeTaggingSettings } from "./before-0-20-settings";
import { upgradeDishColours } from "./before-0-22-dish-colours";
import { upgradeIngredients } from "./before-0-25-ingredients";
import { upgradeOAuthTokens } from "./before-0-26-oauth-tokens";
import { upgradeHouseholdLists } from "./before-0-28-household-lists";
import { upgradeHouseholdNames } from "./before-0-28-household-names";
import { errorFields, upgradeRecipeLines } from "./before-0-28-recipe-lines";
import { upgradeTranscriptionSettings } from "./before-0-29-transcription";

/** Raised when a release adds an upgrade; an instance runs only the passes newer than its own. */
export const UPGRADES_VERSION = 4;

/** The version the passes before the seed corrections bring an instance to; the line pass runs after. */
const BEFORE_CORRECTIONS_VERSION = 2;

/** Settings in an older shape, before the config sync drops the fields it does not know. */
export async function upgradeSettingsFromOlderReleases(): Promise<void> {
  await upgradeTaggingSettings();
  await upgradePromptCopies();
  await upgradeTranscriptionSettings();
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
      oncePerVersion("upgradesVersion", BEFORE_CORRECTIONS_VERSION, {
        // Each pass runs once, on an instance below the version that added it.
        pass: async (from) =>
          from > BEFORE_CORRECTIONS_VERSION
            ? null
            : {
                ...(from < 1 ? await upgradeBefore028() : { rows: 0, links: 0 }),
                householdNames: from < 2 ? await upgradeHouseholdNames() : 0,
              },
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

/** Recipe, grocery and recurring-grocery lines older releases stored, once this build's seed
 * corrections and junk pile are in; else the next boot. */
export async function upgradeLinesFromOlderReleases(): Promise<void> {
  await runOnBoot(
    () =>
      oncePerVersion("upgradesVersion", UPGRADES_VERSION, {
        pass: async (from) => {
          // From 2; from 3 an earlier 0.28 RC ran it, so only the sizes it left as units move.
          if (from < BEFORE_CORRECTIONS_VERSION || from >= UPGRADES_VERSION) return null;
          const state = await readIngredientSeedState();

          if (
            state.correctionsVersion < SEED_CORRECTIONS_VERSION ||
            state.junkSeedVersion < JUNK_SEED_VERSION
          ) {
            throw new Error("the seed corrections or the junk pile are not in yet");
          }
          const sizesOnly = from > BEFORE_CORRECTIONS_VERSION;
          const outcome = await upgradeRecipeLines({ sizesOnly }).catch((error: unknown) => {
            // A failed query's message holds line text: only its class and code go on.
            const { error: name, code } = errorFields(error);

            throw new Error(
              `the lines could not be read or written (${name}${code ? ` ${code}` : ""})`
            );
          });

          if (outcome.recipesSkipped > 0) {
            throw new Error(
              `${outcome.recipesSkipped} recipes were skipped, ${outcome.recipesFoodsOrEstimateFailed} whose foods or nutrition estimate could not be brought up to date`
            );
          }

          return outcome;
        },
        changed: (outcome) =>
          outcome.recipeLinesRewritten + outcome.groceriesRewritten + outcome.recurringRewritten >
          0,
        done: ({ recipesFoodsOrEstimateFailed: stale }) =>
          stale === 0
            ? "Upgraded ingredient lines from older releases"
            : `Upgraded ingredient lines from older releases; ${stale} ${stale === 1 ? "recipe" : "recipes"}: their lines' text is fixed; their foods or nutrition estimate may be the ones stored before`,
      }),
    {
      skipped:
        "Ingredient lines from older releases already upgraded, or wait for the earlier passes",
      failed: "Upgrading ingredient lines from older releases failed",
    }
  );
}
