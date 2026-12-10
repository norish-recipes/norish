/** A copy of `set` with `key` added, or removed where it was in. */
export function toggled<T>(set: ReadonlySet<T>, key: T): Set<T> {
  const next = new Set(set);

  if (!next.delete(key)) next.add(key);

  return next;
}
