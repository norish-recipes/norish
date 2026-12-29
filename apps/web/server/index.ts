import { initCaldavSync } from "@norish/api/caldav/event-listener";
import { initRecipeEnrichmentListener } from "@norish/api/recipes/enrichment-listener";
import { applyNutritionSourcesOnBoot } from "@norish/api/startup/apply-nutrition-sources";
import { cleanUpCatalogueOnBoot } from "@norish/api/startup/clean-up-catalogue";
import { correctSeedOnBoot } from "@norish/api/startup/correct-seed";
import { createServer } from "@norish/api/startup/http-server";
import { runStartupMaintenanceCleanup } from "@norish/api/startup/maintenance-cleanup";
import { runMigrations } from "@norish/api/startup/migrations";
import { recheckUndecidedMintsOnBoot } from "@norish/api/startup/recheck-undecided-mints";
import { registerApiHandlersForQueue } from "@norish/api/startup/register-queue-api-handlers";
import { seedServerConfig } from "@norish/api/startup/seed-config";
import { seedIngredientCatalogueOnFirstBoot } from "@norish/api/startup/seed-ingredient-catalogue";
import { seedJunkPileOnBoot } from "@norish/api/startup/seed-junk-pile";
import { registerShutdownHandlers } from "@norish/api/startup/shutdown";
import {
  upgradeDataFromOlderReleases,
  upgradeLinesFromOlderReleases,
  upgradeSettingsFromOlderReleases,
} from "@norish/api/startup/upgrades";
import { initializeVideoProcessing } from "@norish/api/startup/video-processing";
import { deleteSessionsAndVerifications } from "@norish/auth/secondary-storage";
import { initializeServerConfig, SERVER_CONFIG } from "@norish/config/env-config-server";
import { initializeQueues } from "@norish/queue/registry";
import { startWorkers } from "@norish/queue/start-workers";
import { stopEmbeddedParser } from "@norish/shared-server/embedded-parser";
import { serverLogger as log, redactUrl } from "@norish/shared-server/logger";
import { resolveMasterKey } from "@norish/shared-server/master-key";
import { startRealtimeHub } from "@norish/shared-server/realtime/hub";
import { addBasePath, BASE_PATH } from "@norish/shared/lib/base-path";

async function main() {
  const config = initializeServerConfig();

  log.info("-".repeat(50));
  log.info("Server configuration loaded:");
  log.info(`  Environment: ${config.NODE_ENV}`);
  log.info(`  Database: ${redactUrl(config.DATABASE_URL)}`);
  log.info(`  Auth URL: ${config.AUTH_URL}`);
  log.info(`  Upload dir: ${config.UPLOADS_DIR}`);
  log.info("-".repeat(50));

  await runMigrations();
  // Before the first step that encrypts, decrypts, signs or hashes.
  await resolveMasterKey(deleteSessionsAndVerifications);
  log.info("-".repeat(50));

  // Before the config sync, which drops the fields an older release's settings still hold.
  await upgradeSettingsFromOlderReleases();
  await seedServerConfig();
  log.info("-".repeat(50));

  // A first boot seeds the catalogue before traffic; later boots leave it to
  // the refresh job, so an unchanged file never holds the server up.
  await seedIngredientCatalogueOnFirstBoot();
  // After the seed, so an older release's rows land on the catalogue's foods as an import would.
  await upgradeDataFromOlderReleases();
  // Spellings the seed now gives another food move once, with the foods their words filed there.
  await correctSeedOnBoot();
  log.info("-".repeat(50));

  // Old flagged mints, looked at again whenever the resolver's rules change.
  await recheckUndecidedMintsOnBoot();
  log.info("-".repeat(50));

  // Texts that name no food, which new lines are read without; before the cleanup, whose reading
  // of every line again leaves such a line no own food.
  await seedJunkPileOnBoot();
  // Lines an older release stored with the unit in the name, re-resolved on the corrected catalogue.
  await upgradeLinesFromOlderReleases();
  // What earlier versions left in the catalogue, cleaned once per release that changes the cleanup.
  await cleanUpCatalogueOnBoot();
  log.info("-".repeat(50));

  // Ingredient Nutrition's source numbers, when this release carries new ones.
  await applyNutritionSourcesOnBoot();
  log.info("-".repeat(50));

  await initializeVideoProcessing();
  log.info("-".repeat(50));

  await runStartupMaintenanceCleanup();
  log.info("-".repeat(50));

  registerApiHandlersForQueue();

  // The one Valkey subscriber connection of this process; every internal
  // listener and tRPC subscription registers on it.
  await startRealtimeHub();
  log.info("-".repeat(50));

  initCaldavSync();
  log.info("CalDAV sync service initialized");
  log.info("-".repeat(50));

  // Queues first: the listener enrolls enrichment the moment it receives an
  // event, so subscribing before the registry exists gives it a window in which
  // every kind fails to queue. `startWorkers` initializes them too, and
  // initialization is idempotent, so this only moves the step earlier.
  await initializeQueues();
  log.info("-".repeat(50));

  // Subscribe before any recipe-producing worker or HTTP handler can publish,
  // and await it, so the server never starts creating recipes while claiming a
  // listener it does not have.
  await initRecipeEnrichmentListener();
  log.info("-".repeat(50));

  if (config.ENABLE_WORKERS) {
    await startWorkers();
  } else {
    log.info("BullMQ workers disabled in this process (ENABLE_WORKERS=false)");
  }
  log.info("-".repeat(50));

  const { server, hostname, port } = await createServer();

  // The parser starts on the first URL import, not here.
  registerShutdownHandlers(server, [{ name: "Stop embedded parser", run: stopEmbeddedParser }]);

  server.listen(port, hostname, () => {
    log.info("-".repeat(50));
    log.info("Server ready:");
    log.info(`  HTTP: http://${hostname}:${port}${BASE_PATH}`);
    log.info(`  WS:   ws://${hostname}:${port}${addBasePath("/trpc")}`);
    log.info(`  ENV:  ${SERVER_CONFIG.NODE_ENV}`);
    log.info("-".repeat(50));
  });
}

main().catch((err) => {
  log.fatal({ err }, "Server startup failed");
  process.exit(1);
});
