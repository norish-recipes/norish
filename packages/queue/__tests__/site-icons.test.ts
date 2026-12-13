// @vitest-environment node
import { randomUUID } from "node:crypto";
import type { StartedValkeyContainer } from "@testcontainers/valkey";
import { Queue } from "bullmq";
import { afterAll, beforeAll, expect, it, vi } from "vitest";

import type { SiteIconJobData } from "@norish/queue/contracts/job-types";
import { createTestRecipe, createTestUser } from "@norish/db/__tests__/helpers/db-test-helpers";
import { RepositoryTestBase } from "@norish/db/__tests__/helpers/repository-test-base";
import { queueSiteIcons } from "@norish/queue/site-icons/producer";
import { getBullConnectionOptions } from "@norish/queue/valkey/bullmq";
import { startValkey, valkeyUrl } from "@norish/shared-server/__tests__/helpers/valkey";
import {
  createResolvedRecipe,
  updateResolvedRecipe,
} from "@norish/shared-server/ingredients/recipe-lines";
import { onRecipeSourceWritten } from "@norish/shared-server/recipes/source-written";

vi.mock("@norish/shared-server/realtime/list-changes", () => ({
  announceRecipeListsChanged: async () => undefined,
}));

const base = new RepositoryTestBase("test_queue_site_icons");
let valkey: StartedValkeyContainer;
let queue: Queue<SiteIconJobData>;

beforeAll(async () => {
  await base.setup();
  valkey = await startValkey();
  queue = new Queue("site-icons", { connection: getBullConnectionOptions(valkeyUrl(valkey)) });
  onRecipeSourceWritten((id) => queueSiteIcons(queue, id));
});

afterAll(async () => {
  onRecipeSourceWritten(undefined);
  await queue?.close();
  await valkey?.stop();
  await base.teardown();
});

it("queues only origins on creation and edit, sharing pending jobs with the boot pass", async () => {
  const { id: userId } = await createTestUser();
  const id = randomUUID();
  const pending = async () => (await queue.getWaiting()).map((job) => job.data.origin).sort();

  await createTestRecipe(userId, { url: "https://food.test/old" });
  await createResolvedRecipe(
    id,
    userId,
    {
      name: "Bread",
      url: "https://www.food.test/bread?private=yes",
      systemUsed: "metric",
    },
    { userId }
  );
  await expect.poll(pending).toEqual(["https://www.food.test"]);
  await updateResolvedRecipe(id, userId, { url: "https://other.test/bread" }, { userId });
  await expect.poll(pending).toEqual(["https://other.test", "https://www.food.test"]);
  await createTestRecipe(userId, { url: "https://old.test/soup" });
  await queueSiteIcons(queue);
  expect(await pending()).toEqual([
    "https://old.test",
    "https://other.test",
    "https://www.food.test",
  ]);
});
