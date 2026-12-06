import { readIngredientSeedState } from "@norish/shared-server/ingredients/seed/catalogue-seed";
import { cleanUpCatalogueOnFirstStart } from "@norish/shared-server/ingredients/seed/first-start-cleanup";

import { runOnBoot } from "./run-on-boot";
import { UPGRADES_VERSION } from "./upgrades";

/** The first start's catalogue cleanup, before traffic, once the ingredient lines are upgraded:
 * it reads lines by their text. */
export async function cleanUpCatalogueOnBoot(): Promise<void> {
  await runOnBoot(
    async () => {
      if ((await readIngredientSeedState()).upgradesVersion < UPGRADES_VERSION) {
        throw new Error("it waits for the ingredient line upgrade");
      }

      return await cleanUpCatalogueOnFirstStart();
    },
    {
      skipped: "Ingredient catalogue already cleaned up for this release",
      failed: "Cleaning up the ingredient catalogue failed",
    }
  );
}
