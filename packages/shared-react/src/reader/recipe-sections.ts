"use client";

import type { DeviceKind } from "@norish/shared/contracts/zod/device-preferences";

import { HIDDEN_ITEMS } from "./hidden-items";
import { useDevicePreference } from "./use-device-preference";

export type RecipeSection =
  | "ingredients"
  | "steps"
  | "notes"
  | "rating"
  | "cookbooks"
  | "nutrition"
  | "provenance"
  | "source";

/** The recipe page's fixed layout: one array per column (phone list; desktop left and right). */
const LAYOUT: Record<DeviceKind, readonly (readonly RecipeSection[])[]> = {
  phone: [
    ["ingredients", "steps", "notes", "rating", "cookbooks", "nutrition", "provenance", "source"],
  ],
  desktop: [
    ["ingredients", "nutrition"],
    ["provenance", "notes", "steps", "rating", "cookbooks", "source"],
  ],
};

/** What a Share Link's reader has no business with: they own no rating or cookbooks. */
const NOT_SHARED: readonly string[] = ["rating", "cookbooks"];

/** The sections to draw for `kind`, less the reader's Hidden Items. */
export function recipeSections(
  kind: DeviceKind,
  hiddenItems: readonly string[],
  { shared = false }: { shared?: boolean } = {}
): RecipeSection[][] {
  const hideable: readonly string[] = HIDDEN_ITEMS;
  const hidden = (name: string) =>
    (hideable.includes(name) && hiddenItems.includes(name)) ||
    (shared && NOT_SHARED.includes(name));

  return LAYOUT[kind].map((column) => column.filter((name) => !hidden(name)));
}

export function useRecipeSections(
  kind: DeviceKind,
  options?: { shared?: boolean }
): RecipeSection[][] {
  const [hiddenItems] = useDevicePreference("hiddenItems");

  return recipeSections(kind, hiddenItems, options);
}
