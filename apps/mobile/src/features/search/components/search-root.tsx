import type { ReactNode } from "react";
import { InSearchContext } from "@/lib/in-search";
import { searchStore } from "@/lib/search-session";

import { LibraryFiltersProvider } from "@norish/shared-react/recipes";

/** Search's own filters, apart from the Recipes tab's and never stored, over its stack's pages. */
export function SearchRoot({ children }: { children: ReactNode }) {
  return (
    <InSearchContext value>
      <LibraryFiltersProvider store={searchStore}>{children}</LibraryFiltersProvider>
    </InSearchContext>
  );
}
