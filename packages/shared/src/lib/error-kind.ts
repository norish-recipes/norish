/** An error by its name, for a log its message may not reach: that can hold what someone said. */
export const errorKind = (error: unknown): string =>
  error instanceof Error ? error.name : typeof error;
