import { initCaldavSync } from "@norish/api/caldav/event-listener";
import { initRecipeEnrichmentListener } from "@norish/api/recipes/enrichment-listener";
import { registerApiHandlersForQueue } from "@norish/api/startup/register-queue-api-handlers";
import { registerShutdownHandlers } from "@norish/api/startup/shutdown";
import { deleteSessionsAndVerifications } from "@norish/auth/secondary-storage";
import { initializeServerConfig } from "@norish/config/env-config-server";
import { initializeQueues } from "@norish/queue/registry";
import { startWorkers } from "@norish/queue/start-workers";
import { stopEmbeddedParser } from "@norish/shared-server/embedded-parser";
import { serverLogger as log, redactUrl } from "@norish/shared-server/logger";
import { resolveMasterKey } from "@norish/shared-server/master-key";
import { startRealtimeHub } from "@norish/shared-server/realtime/hub";

async function main() {
  const config = initializeServerConfig();

  log.info("-".repeat(50));
  log.info("Worker configuration loaded:");
  log.info(`  Environment: ${config.NODE_ENV}`);
  log.info(`  Database: ${redactUrl(config.DATABASE_URL)}`);
  log.info(`  Upload dir: ${config.UPLOADS_DIR}`);
  log.info(`  Recipe import concurrency: ${config.RECIPE_IMPORT_CONCURRENCY}`);
  log.info("-".repeat(50));

  // Before the first step that encrypts, decrypts, signs or hashes.
  await resolveMasterKey(deleteSessionsAndVerifications);
  log.info("-".repeat(50));

  registerApiHandlersForQueue();

  await startRealtimeHub();
  log.info("-".repeat(50));

  initCaldavSync();
  log.info("CalDAV sync service initialized");
  log.info("-".repeat(50));

  await initializeQueues();
  log.info("-".repeat(50));

  await initRecipeEnrichmentListener();
  log.info("-".repeat(50));

  await startWorkers();
  log.info("-".repeat(50));

  registerShutdownHandlers(null, [{ name: "Stop embedded parser", run: stopEmbeddedParser }]);

  log.info("Worker ready");
}

main().catch((err) => {
  log.fatal({ err }, "Worker startup failed");
  process.exit(1);
});
