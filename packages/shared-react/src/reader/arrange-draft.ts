import type {
  DeviceKind,
  DevicePreferences,
  RecipeSection,
} from "@norish/shared/contracts/zod/device-preferences";
import {
  DEFAULT_SECTION_ORDER,
  RECIPE_SECTIONS,
} from "@norish/shared/contracts/zod/device-preferences";

import { partitionHiddenItems } from "./hidden-items";
import { arrangedSections, withArrangedSections } from "./section-order";

/** What the Arrange page panel edits before Save: the order, which sections show, and the colour. */
export type ArrangeDraft = Pick<
  DevicePreferences,
  "sectionOrder" | "hiddenItems" | "recipePageColor"
>;

/** Every section, hidden ones too, in the draft's columns (a phone's one list, or left and right). */
export const draftColumns = (pageKind: DeviceKind, draft: ArrangeDraft): RecipeSection[][] =>
  arrangedSections(pageKind, draft.sectionOrder, []);

/** `draft` with `columns` as the arrangement for `pageKind`; names it does not know keep their place. */
export const withDraftColumns = (
  pageKind: DeviceKind,
  draft: ArrangeDraft,
  columns: readonly (readonly RecipeSection[])[]
): ArrangeDraft => ({
  ...draft,
  sectionOrder: withArrangedSections(draft.sectionOrder, pageKind, columns),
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

/** The default order for `pageKind` with every section shown; other Hidden Items and the colour stay. */
export function resetDraftSections(pageKind: DeviceKind, draft: ArrangeDraft): ArrangeDraft {
  const defaults = arrangedSections(pageKind, DEFAULT_SECTION_ORDER, []);
  const sections = new Set<string>(defaults.flat());

  return {
    ...withDraftColumns(pageKind, draft, defaults),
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

const sameColumns = (a: RecipeSection[][], b: RecipeSection[][]) =>
  a.length === b.length &&
  a.every((column, i) => column.length === b[i]?.length && column.every((s, j) => s === b[i]?.[j]));

/**
 * What Save writes: only what the reader changed since `base`, applied on top of `stored` as it is
 * now, so a name or choice changed elsewhere meanwhile, or one this app does not know, stays. After
 * Reset the order and sections are compared with `stored` instead, so the defaults always land.
 */
export function changesToSave(
  pageKind: DeviceKind,
  base: ArrangeDraft,
  draft: ArrangeDraft,
  stored: ArrangeDraft,
  reset = false
): Partial<ArrangeDraft> {
  const changes: Partial<ArrangeDraft> = {};
  const from = reset ? stored : base;
  const flipped = RECIPE_SECTIONS.filter(
    (section) => from.hiddenItems.includes(section) !== draft.hiddenItems.includes(section)
  );

  const drawn = draftColumns(pageKind, draft);

  if (!sameColumns(draftColumns(pageKind, from), drawn)) {
    changes.sectionOrder = withArrangedSections(stored.sectionOrder, pageKind, drawn);
  }
  if (flipped.length > 0) {
    const { selected, carried } = partitionHiddenItems(stored.hiddenItems, RECIPE_SECTIONS);
    const hidden = new Set<string>(selected);

    for (const section of flipped) {
      if (draft.hiddenItems.includes(section)) hidden.add(section);
      else hidden.delete(section);
    }
    changes.hiddenItems = [...hidden, ...carried];
  }
  if (draft.recipePageColor !== base.recipePageColor) {
    changes.recipePageColor = draft.recipePageColor;
  }

  return changes;
}
