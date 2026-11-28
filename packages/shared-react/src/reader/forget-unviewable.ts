import type { Query, QueryClient } from "@tanstack/react-query";
import { partialMatchKey } from "@tanstack/react-query";

import type { PlannedItemFromQuery } from "@norish/shared/contracts";
import { sharedPlanOf } from "@norish/shared/lib/shared-plan";

import type { useTRPC } from "../trpc";
import type { RowAccess } from "./permission-selectors";
import { normalizePermissionsData, selectPlanOnly, selectSees } from "./permission-selectors";

type Row = { id: string; householdId: string };

const isRow = (value: unknown): value is Row =>
  typeof value === "object" &&
  value !== null &&
  typeof (value as Partial<Row>).id === "string" &&
  typeof (value as Partial<Row>).householdId === "string";

/** The recipe or cookbook a cached value stands for: itself, or the one a Library item wraps. */
function rowOf(value: unknown): Row | null {
  if (isRow(value)) return value;
  if (typeof value !== "object" || value === null) return null;
  const { recipe, cookbook } = value as { recipe?: unknown; cookbook?: unknown };

  return isRow(recipe) ? recipe : isRow(cookbook) ? cookbook : null;
}

/** `node` without the rows `keep` refuses, in its lists and pages at any depth; `node` itself when
 * it held none. Each row met is noted in `seen`, by id, with its household. */
function withoutRows(
  node: unknown,
  keep: (row: Row) => boolean,
  seen: Map<string, string>
): unknown {
  if (typeof node !== "object" || node === null || node instanceof Date) return node;
  let changed = false;
  const walk = (child: unknown): unknown => {
    const next = withoutRows(child, keep, seen);

    if (next !== child) changed = true;

    return next;
  };

  if (Array.isArray(node)) {
    const kept = node.flatMap((item) => {
      const row = rowOf(item);

      if (!row) return [walk(item)];
      seen.set(row.id, row.householdId);
      if (keep(row)) return [item];
      changed = true;

      return [];
    });

    return changed ? kept : node;
  }

  const entries = Object.entries(node).map(([key, child]) => [key, walk(child)] as const);

  return changed ? Object.fromEntries(entries) : node;
}

/** The id a read names, as a recipe's or cookbook's own reads do. */
function namedId(queryKey: readonly unknown[]) {
  const input = (queryKey[1] as { input?: Record<string, unknown> } | undefined)?.input;

  return [input?.id, input?.recipeId, input?.cookbookId].find(
    (id): id is string => typeof id === "string"
  );
}

/**
 * Takes out of every cached read what `access` no longer lets the Reader view: an ended or expired
 * share's recipes and cookbooks, or a left household's. Lists lose the rows; a read of one goes,
 * unless a page shows it, which then rereads it gone. Unknown permissions change nothing. A recipe
 * of a household sharing only its plan stays in its own reads while a cached entry names it.
 */
export function forgetUnviewable(
  queryClient: QueryClient,
  trpc: ReturnType<typeof useTRPC>,
  access: RowAccess
) {
  if (access.householdId === null) return;
  const gone = new Set<Query>();
  const planned = forgetSharedEntries(queryClient, trpc, access, gone);
  const listed = (householdId: string) => selectSees(access, householdId);
  const viewable = ({ id, householdId }: Row) =>
    listed(householdId) || (selectPlanOnly(access, householdId) && planned.has(id));
  const scopes = [trpc.recipes.pathKey(), trpc.cookbooks.pathKey(), trpc.library.pathKey()];
  const queries = queryClient
    .getQueryCache()
    .findAll({ predicate: (query) => scopes.some((key) => partialMatchKey(query.queryKey, key)) });
  const households = new Map<string, string>();

  for (const query of queries) {
    const data = query.state.data;
    const row = isRow(data) ? data : null;

    if (row) {
      households.set(row.id, row.householdId);
      if (!viewable(row)) gone.add(query);
      continue;
    }
    const next = withoutRows(data, (kept) => listed(kept.householdId), households);

    if (next !== data) queryClient.setQueryData(query.queryKey, next);
  }
  // What a recipe or cookbook's own reads hold (its members, cookbooks, nutrition) goes with it.
  for (const query of queries) {
    const id = namedId(query.queryKey) ?? "";
    const householdId = households.get(id);

    if (householdId !== undefined && !viewable({ id, householdId })) gone.add(query);
  }
  for (const query of gone) {
    if (query.getObserversCount() === 0) queryClient.getQueryCache().remove(query);
  }
}

/** A plan's entries go with its share: from every cached range, those of a household neither the
 * Reader's nor sharing its plan now, and the ranges of a plan not shared now go whole (`gone`).
 * Answers the recipes the entries left name. */
function forgetSharedEntries(
  queryClient: QueryClient,
  trpc: ReturnType<typeof useTRPC>,
  access: RowAccess,
  gone: Set<Query>
): Set<string> {
  const planned = new Set<string>();

  const live = access.planSharers.map((sharer) => sharer.id);
  const shown = (householdId: string) =>
    householdId === access.householdId || live.includes(householdId);
  const ranges = queryClient
    .getQueryCache()
    .findAll({ queryKey: trpc.calendar.listItems.queryKey() });

  for (const query of ranges) {
    const plan = sharedPlanOf((query.queryKey[1] as { input?: unknown } | undefined)?.input);
    const items = query.state.data as PlannedItemFromQuery[] | undefined;
    const kept = items?.filter((item) => shown(item.householdId));

    if (typeof plan === "object" && !live.includes(plan.householdId)) gone.add(query);
    else for (const item of kept ?? []) if (item.recipeId) planned.add(item.recipeId);
    if (!items || !kept || kept.length === items.length) continue;
    // As written, read or not, and flagged for a reread as it was.
    const { dataUpdatedAt, isInvalidated } = query.state;

    queryClient.setQueryData(query.queryKey, kept, { updatedAt: dataUpdatedAt });
    if (isInvalidated) {
      void queryClient.invalidateQueries({
        queryKey: query.queryKey,
        exact: true,
        refetchType: "none",
      });
    }
  }

  return planned;
}

/** Rereads every read of a recipe of `householdId` the Reader sees only through its shared plan, once
 * that plan changed: one whose entry is gone answers gone. */
export function rereadPlanOnlyRecipes(
  queryClient: QueryClient,
  trpc: ReturnType<typeof useTRPC>,
  householdId: string
) {
  const access = normalizePermissionsData(
    queryClient.getQueryData(trpc.permissions.get.queryKey())
  );

  if (access.householdId === null || !selectPlanOnly(access, householdId)) return;
  const scope = trpc.recipes.pathKey();
  const ids = new Set(
    queryClient
      .getQueryCache()
      .findAll({ queryKey: scope })
      .flatMap(({ state: { data } }) =>
        isRow(data) && data.householdId === householdId ? [data.id] : []
      )
  );

  void queryClient.invalidateQueries({
    queryKey: scope,
    predicate: (query) => ids.has(namedId(query.queryKey) ?? ""),
  });
}
