import type {
  DeviceKind,
  DevicePreferences,
  RecipeSection,
} from "@norish/shared/contracts/zod/device-preferences";
import { DEFAULT_SECTION_ORDER } from "@norish/shared/contracts/zod/device-preferences";

import { arrangedSections, withArrangedSections } from "./section-order";

/** What the Arrange page panel edits before Save: the order, which sections show, and the colour. */
export type ArrangeDraft = Pick<
  DevicePreferences,
  "sectionOrder" | "hiddenItems" | "recipePageColor"
>;

/** Every section, hidden ones too, in the draft's columns (a phone's one list, or left and right). */
export const draftColumns = (kind: DeviceKind, draft: ArrangeDraft): RecipeSection[][] =>
  arrangedSections(kind, draft.sectionOrder, []);

/** `draft` with `columns` as the arrangement for `kind`; names it does not know keep their place. */
export const withDraftColumns = (
  kind: DeviceKind,
  draft: ArrangeDraft,
  columns: readonly (readonly RecipeSection[])[]
): ArrangeDraft => ({
  ...draft,
  sectionOrder: withArrangedSections(draft.sectionOrder, kind, columns),
});

/** Shows or hides one section: its Hidden Item, other stored names untouched. */
export function withSectionShown(
  draft: ArrangeDraft,
  section: RecipeSection,
  shown: boolean
): ArrangeDraft {
  if (draft.hiddenItems.includes(section) === !shown) return draft;

  return {
    ...draft,
    hiddenItems: shown
      ? draft.hiddenItems.filter((item) => item !== section)
      : [...draft.hiddenItems, section],
  };
}

/** The default order for `kind` with every section shown; other Hidden Items and the colour stay. */
export function resetDraftSections(kind: DeviceKind, draft: ArrangeDraft): ArrangeDraft {
  const defaults = arrangedSections(kind, DEFAULT_SECTION_ORDER, []);
  const sections = new Set<string>(defaults.flat());

  return {
    ...withDraftColumns(kind, draft, defaults),
    hiddenItems: draft.hiddenItems.filter((item) => !sections.has(item)),
  };
}

/** `columns` with `section` taken out of its column and put at `index` of column `to`. */
export function moveSection(
  columns: readonly (readonly RecipeSection[])[],
  section: RecipeSection,
  to: number,
  index: number
): RecipeSection[][] {
  const without = columns.map((column) => column.filter((name) => name !== section));
  const target = without[to];

  if (!target) return columns.map((column) => [...column]);
  target.splice(Math.min(Math.max(index, 0), target.length), 0, section);

  return without;
}
