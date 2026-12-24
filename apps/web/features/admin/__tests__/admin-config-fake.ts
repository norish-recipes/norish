/** What `useAdminConfig` reads in a component test, by config key; a test sets the ones it needs. */
export const configs: Record<string, unknown> = {};

export function setConfigs(next: Record<string, unknown>) {
  for (const key of Object.keys(configs)) delete configs[key];
  Object.assign(configs, next);
}

const selected = new Map<string, unknown>();

export const useAdminConfig = (key: string, select?: (value: unknown) => unknown) => {
  if (!select) return configs[key];
  const value = select(configs[key]);
  const same = `${key}:${JSON.stringify(value)}`;

  // Like the query's structural sharing: an unchanged selection keeps its identity.
  if (!selected.has(same)) selected.set(same, value);

  return selected.get(same);
};
