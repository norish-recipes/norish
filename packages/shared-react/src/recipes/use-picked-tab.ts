"use client";

import { useState } from "react";

import type { RecipeTab, RecipeTabKey } from "./recipe-tabs";

/** The shown tab: pinned from the first one drawn, until the reader picks another or it goes. */
export function usePickedTab(tabs: readonly RecipeTab[]) {
  const [picked, setPicked] = useState<RecipeTabKey | null>(null);
  const selected = tabs.find((tab) => tab.key === picked)?.key ?? tabs[0]?.key;

  // Pinned during render, so the server and the browser draw the same first tab.
  if (selected !== undefined && selected !== picked) setPicked(selected);

  return [selected, setPicked] as const;
}
