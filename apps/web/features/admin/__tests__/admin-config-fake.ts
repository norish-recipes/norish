import { useState } from "react";
import { replaceEqualDeep } from "@tanstack/react-query";

/** What `useAdminConfig` reads in a component test, by config key; a test sets the ones it needs. */
export const configs: Record<string, unknown> = {};
let loaded = true;

/** `undefined` is a read that has not answered. */
export function setConfigs(next: Record<string, unknown> | undefined) {
  loaded = next !== undefined;
  for (const key of Object.keys(configs)) delete configs[key];
  Object.assign(configs, next);
}

export function useAdminConfig(key: string, select?: (value: unknown) => unknown) {
  const [previous] = useState<{ value?: unknown }>(() => ({}));

  // As the query does (its `shareEqual` differs for Dates only, which no config holds): nothing is
  // selected before data, and an equal selection keeps its identity.
  if (!loaded) return undefined;
  if (!select) return configs[key];

  return (previous.value = replaceEqualDeep(previous.value, select(configs[key])));
}
