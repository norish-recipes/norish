import type { MutationFunctionContext, MutationOptions, QueryClient } from "@tanstack/react-query";

import { MUTATION_SEND_TIMEOUT_MS } from "./outbox-link";

/** Pantry writes go one at a time, in the order made: each is sent at the version the one before it
 * bumped in the cache, so one sent ahead would be refused as stale, or name an entry not there. */
export const PANTRY_WRITES_SCOPE = { id: "pantry-writes" };

/** One plan write at a time: each is its own request, and two can reach the server in either
 * order, so the second waits for the first's answer. */
export const PLAN_WRITES_SCOPE = { id: "calendar-plan-writes" };

/** One at a time, in the order made: each write is sent at the version the one before it bumped in
 * the cache, so one sent ahead would be refused as stale. */
export const GROCERY_WRITES_SCOPE = { id: "grocery-writes" };

/** Resolves once every write made before it in `scope` has settled: a turn of its own in their order.
 * One that never settles holds it no longer than their sends may take, and one more. */
async function writesSettled(queryClient: QueryClient, scope: { id: string }): Promise<void> {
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

const writesAhead = new WeakMap<object, Promise<unknown>>();

/** A mutation whose send waits for the writes made before it in the `scopes` its variables name. They
 * are noted as it is made: writes in two scopes waiting for later ones would wait for each other. */
export function sentAfter<
  TData,
  TError,
  TVariables extends object,
  TContext,
  TOptions extends MutationOptions<TData, TError, TVariables, TContext>,
>(
  queryClient: QueryClient,
  scopes: (variables: TVariables) => Array<{ id: string }>,
  options: TOptions & MutationOptions<TData, TError, TVariables, TContext>
): TOptions {
  const { onMutate, mutationFn } = options;

  return {
    ...options,
    onMutate: (variables: TVariables, context: MutationFunctionContext) => {
      const ahead = scopes(variables).map((scope) => writesSettled(queryClient, scope));

      writesAhead.set(variables, Promise.all(ahead));

      return onMutate?.(variables, context);
    },
    ...(mutationFn && {
      mutationFn: async (variables: TVariables, context: MutationFunctionContext) => {
        await writesAhead.get(variables);

        return mutationFn(variables, context);
      },
    }),
  };
}
