import type { QueryClient } from "@tanstack/react-query";

import { MUTATION_SEND_TIMEOUT_MS } from "./outbox-link";

/** Pantry writes go one at a time, in the order made: each is sent at the version the one before it
 * bumped in the cache, so one sent ahead would be refused as stale, or name an entry not there. */
export const PANTRY_WRITES_SCOPE = { id: "pantry-writes" };

/** One plan write at a time: each is its own request, and two can reach the server in either
 * order, so the second waits for the first's answer. */
export const PLAN_WRITES_SCOPE = { id: "calendar-plan-writes" };

/** Resolves once every write made before it in `scope` has settled: a turn of its own in their order.
 * One that never settles holds it no longer than their sends may take, and one more. */
export async function writesSettled(
  queryClient: QueryClient,
  scope: { id: string }
): Promise<void> {
  const cache = queryClient.getMutationCache();
  const ahead = cache.findAll({
    status: "pending",
    predicate: ({ options }) => options.scope?.id === scope.id,
  });

  if (ahead.length === 0) return;
  const turn = cache.build(queryClient, { scope, mutationFn: async () => {} });
  let timer: ReturnType<typeof setTimeout> | undefined;
  const overdue = new Promise<void>((resolve) => {
    timer = setTimeout(resolve, MUTATION_SEND_TIMEOUT_MS * (ahead.length + 1));
  });

  await Promise.race([turn.execute(undefined), overdue]);
  clearTimeout(timer);
}
