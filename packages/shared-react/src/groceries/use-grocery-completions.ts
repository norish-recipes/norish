import { useQuery } from "@tanstack/react-query";

import type { Completions } from "@norish/shared/lib/completions";
import { completionsFor } from "@norish/shared/lib/completions";
import { foldName } from "@norish/shared/lib/fold-name";

import { useTRPC } from "../trpc";
import { useParsedGroceryName } from "./use-parsed-grocery-name";

const NONE: Completions = { offered: [], ghost: null };

/**
 * The Completions for a new grocery's field text, from the names the household keeps that are not
 * open on the list. The typed amount stays: each fill is the whole field text: "2 mi" fills as "2 milk".
 */
export function useGroceryCompletions(raw: string): Completions {
  const trpc = useTRPC();
  const name = useParsedGroceryName(raw);
  const { data: names = [] } = useQuery(trpc.groceries.names.queryOptions());
  const { data: open = [] } = useQuery({
    ...trpc.groceries.list.queryOptions(),
    select: (list) => list.groceries.filter((g) => !g.isDone).map((g) => foldName(g.name)),
  });
  const text = raw.trimEnd();

  // Nothing until a name is typed ("2" is only an amount). The name is the end of the text; one
  // the parser moved elsewhere ("milk 2") offers nothing.
  if (!/\p{L}/u.test(name) || foldName(text.slice(text.length - name.length)) !== foldName(name)) {
    return NONE;
  }

  const lead = text.slice(0, text.length - name.length);
  const typed = name + raw.slice(text.length);
  const { offered, ghost } = completionsFor(
    typed,
    names.filter((candidate) => !open.includes(foldName(candidate)))
  );
  const inField = (completion: { text: string; fill: string }) => ({
    text: completion.text,
    fill: lead + completion.fill,
  });

  return { offered: offered.map(inField), ghost: ghost && inField(ghost) };
}
