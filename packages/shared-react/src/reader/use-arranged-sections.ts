"use client";

import type { DeviceKind, RecipeSection } from "@norish/shared/contracts/zod/device-preferences";

import { arrangedSections } from "./section-order";
import { useDevicePreference } from "./use-device-preference";

/** The sections to draw for `kind` from the reader's seeded Section Order and Hidden Items, so the
 * first frame is already in order. One array for a phone, `[left, right]` for a desktop. */
export function useArrangedSections(kind: DeviceKind): RecipeSection[][] {
  const [order] = useDevicePreference("sectionOrder");
  const [hidden] = useDevicePreference("hiddenItems");

  return arrangedSections(kind, order, hidden);
}
