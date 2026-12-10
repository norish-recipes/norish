"use client";

import { useState } from "react";

import type { RecipeTab, RecipeTabKey } from "./recipe-tabs";

/** The picked tab while it is still drawn, else the first; undefined with no tab at all. */
export function usePickedTab(tabs: readonly RecipeTab[]) {
  const [picked, setPicked] = useState<RecipeTabKey | null>(null);
  const selected = tabs.find((tab) => tab.key === picked)?.key ?? tabs[0]?.key;

  return [selected, setPicked] as const;
}
