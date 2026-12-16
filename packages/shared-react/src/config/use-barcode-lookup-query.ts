import { useQuery } from "@tanstack/react-query";

import { useTRPC } from "../trpc";

/** Whether a new barcode is looked up on Open Food Facts, which the scanner credits. */
export function useBarcodeLookupQuery() {
  const trpc = useTRPC();
  const { data } = useQuery({
    ...trpc.config.barcodeLookupEnabled.queryOptions(),
    staleTime: 5 * 60 * 1000,
  });

  return data ?? false;
}
