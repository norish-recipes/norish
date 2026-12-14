import { useQueryClient } from "@tanstack/react-query";

import type { EventName, PayloadOf } from "@norish/shared/contracts/realtime/catalogue";
import type { PantryRealtime } from "@norish/shared/contracts/realtime/pantry";

import type { PantryData } from "./types";
import { editCachedReads } from "../offline/write-over-read";
import { useKeepsCurrent, useRealtimeSubscription } from "../realtime";
import { useTRPC } from "../trpc";
import { goneEntriesOf, mergePantryChange } from "./pantry-merge";

type Payload<E extends EventName<PantryRealtime>> = PayloadOf<PantryRealtime, E>;

/**
 * A housemate's Pantry lands here without a reload: the handlers are the same
 * idempotent merges the mutations' optimistic writes use, so the actor's own
 * echo is a no-op and nothing is suppressed.
 */
export function usePantrySubscription() {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const queryKey = trpc.pantry.list.queryKey();

  useKeepsCurrent([queryKey]);
  // What the Pantry covers is what "From your recipes" leaves out.
  const suggestionsKey = trpc.pantry.suggestions.queryKey();
  // A fresh or lagged subscription reads the Pantry again; the merges cannot close a gap.
  const live = {
    liveQueryKeys: [
      queryKey,
      suggestionsKey,
      trpc.library.list.pathKey(),
      trpc.cookbooks.recipes.pathKey(),
    ],
  };
  // Recipe lists filtered to what the Pantry covers read it too.
  const invalidateCovered = () => {
    void queryClient.invalidateQueries({ queryKey: suggestionsKey });
    void queryClient.invalidateQueries(trpc.library.list.pathFilter());
    void queryClient.invalidateQueries(trpc.cookbooks.recipes.pathFilter());
  };

  const merge = (change: Parameters<typeof mergePantryChange>[1]) => {
    const gone = goneEntriesOf(queryClient);
    const writing = queryClient.isMutating({ mutationKey: trpc.pantry.pathKey() }) > 0;

    for (const id of change.removedIds ?? []) gone.add(id);
    // A Pantry not read yet stays unread, and one due a reread still gets it.
    editCachedReads<PantryData>(queryClient, { queryKey, exact: true }, (held) =>
      mergePantryChange(held, change, { gone, writing })
    );
    invalidateCovered();
  };
  const onEntry = ({ item, removedIds }: Payload<"added">) =>
    merge({ entries: [item], removedIds });

  useRealtimeSubscription<Payload<"added">>(trpc.pantry.onAdded, { ...live, onEvent: onEntry });
  useRealtimeSubscription<Payload<"updated">>(trpc.pantry.onUpdated, { ...live, onEvent: onEntry });

  useRealtimeSubscription<Payload<"removed">>(trpc.pantry.onRemoved, {
    ...live,
    onEvent: ({ itemId }) => merge({ entries: [], removedIds: [itemId] }),
  });
}
