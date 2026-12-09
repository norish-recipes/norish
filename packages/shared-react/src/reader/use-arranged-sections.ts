"use client";

import type { DeviceKind, RecipeSection } from "@norish/shared/contracts/zod/device-preferences";

import { arrangedSections, sharedPageSections } from "./section-order";
import { useDevicePreference } from "./use-device-preference";

/** The sections to draw for `kind` from the reader's seeded Section Order and Hidden Items, so the
 * first frame is already in order. One array for a phone, `[left, right]` for a desktop. A Share
 * Link (`shared`) gets the default order without what the reader hid. */
export function useArrangedSections(
  kind: DeviceKind,
  { shared = false }: { shared?: boolean } = {}
): RecipeSection[][] {
  const [order] = useDevicePreference("sectionOrder");
  const [hidden] = useDevicePreference("hiddenItems");

  return shared ? sharedPageSections(kind, hidden) : arrangedSections(kind, order, hidden);
}
