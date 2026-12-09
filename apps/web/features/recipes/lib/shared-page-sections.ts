import type { DeviceKind, RecipeSection } from "@norish/shared/contracts/zod/device-preferences";
import { arrangedSections } from "@norish/shared-react/reader";
import { DEFAULT_SECTION_ORDER } from "@norish/shared/contracts/zod/device-preferences";

/** What a signed-out reader has no business with: they own no rating, cookbooks or provenance. */
const NOT_SHARED: RecipeSection[] = ["rating", "cookbooks", "provenance"];

/** A Share Link's page draws the default order, whatever the visitor stored on their device. */
export const sharedPageSections = (kind: DeviceKind): RecipeSection[][] =>
  arrangedSections(kind, DEFAULT_SECTION_ORDER, []).map((column) =>
    column.filter((name) => !NOT_SHARED.includes(name))
  );
