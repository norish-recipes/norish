import { useQuery } from "@tanstack/react-query";

import { useTRPC } from "../trpc";
import { NONE } from "./types";

/** The AI keys refused or missing, by block; empty while all answer. */
export function useAIKeyRejectionsQuery() {
  const trpc = useTRPC();
  const { data } = useQuery(trpc.admin.aiKeyRejections.queryOptions());

  return data ?? NONE;
}
