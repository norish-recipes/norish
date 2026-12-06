import type { QueryKey } from "@tanstack/react-query";

/** The input a tRPC query key was made with; undefined for a bare path or another shape. */
export function queryInputOf(queryKey: QueryKey): unknown {
  const options = queryKey[1];

  return typeof options === "object" && options !== null && "input" in options
    ? options.input
    : undefined;
}
