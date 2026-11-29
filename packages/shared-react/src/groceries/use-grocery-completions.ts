import { useQuery } from "@tanstack/react-query";

import type { Completions } from "@norish/shared/lib/completions";
import { completionsFor } from "@norish/shared/lib/completions";
import { foldName } from "@norish/shared/lib/fold-name";

import { useTRPC } from "../trpc";
import { useParsedGroceryName } from "./use-parsed-grocery-name";

const NONE: Completions = { offered: [], ghost: null };

/**
 * The Completions for a new grocery's field text, from the names the household keeps that are not
 * open on the list. Each fill is the typed amount exactly as typed, then the name's fill.
 */
export function useGroceryCompletions(raw: string): Completions {
  const trpc = useTRPC();
  const name = useParsedGroceryName(raw);
  const text = raw.trimEnd();
  // "2" is only an amount. The name must be the literal end of the text; one the parser moved
  // or normalised ("milk 2", "2,5% mi") offers nothing.
  const typing = /\p{L}/u.test(name) && text.endsWith(name);
  // Read each time a name is started; before that and offline the cached names answer.
  const { data: names = [] } = useQuery({
    ...trpc.groceries.names.queryOptions(),
    enabled: typing,
    staleTime: 0,
  });
  const { data: open = [] } = useQuery({
    ...trpc.groceries.list.queryOptions(),
    select: (list) => list.groceries.filter((g) => !g.isDone).map((g) => foldName(g.name)),
  });

  if (!typing) return NONE;

  const lead = text.slice(0, text.length - name.length);
  const { offered, ghost } = completionsFor(
    raw.slice(lead.length),
    names.filter((candidate) => !open.includes(foldName(candidate)))
  );
  const inField = (completion: { text: string; fill: string }) => ({
    text: completion.text,
    fill: lead + completion.fill,
  });

  return { offered: offered.map(inField), ghost: ghost && inField(ghost) };
}
