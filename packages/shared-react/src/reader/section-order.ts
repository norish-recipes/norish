import type {
  DeviceKind,
  RecipeSection,
  SectionOrder,
} from "@norish/shared/contracts/zod/device-preferences";
import {
  DEFAULT_SECTION_ORDER,
  RECIPE_SECTIONS,
} from "@norish/shared/contracts/zod/device-preferences";

const isSection = (name: string): name is RecipeSection =>
  RECIPE_SECTIONS.some((section) => section === name);

/** `columns` with each section in `defaults` that none holds put beside its nearest default
 * neighbour: after the one before it, else before the one after it, else at the column's start. */
function slotMissing(columns: string[][], defaults: readonly (readonly string[])[]): string[][] {
  const placed = columns.map((column) => [...column]);

  defaults.forEach((defaultColumn, defaultColumnIndex) => {
    defaultColumn.forEach((name, defaultIndex) => {
      if (placed.some((column) => column.includes(name))) return;

      const before = defaultColumn.slice(0, defaultIndex).reverse();
      const after = defaultColumn.slice(defaultIndex + 1);
      const anchor = [...before, ...after].find((other) =>
        placed.some((column) => column.includes(other))
      );
      const column =
        placed.find((candidate) => anchor !== undefined && candidate.includes(anchor)) ??
        placed[defaultColumnIndex];

      if (!column) return;

      const insertAt =
        anchor === undefined ? 0 : column.indexOf(anchor) + (before.includes(anchor) ? 1 : 0);

      column.splice(insertAt, 0, name);
    });
  });

  return placed;
}

/** The sections to draw, one array per column (phone list; desktop left and right). Unknown and
 * hidden names are left out, a never-placed section lands by its default neighbours. */
export function arrangedSections(
  kind: DeviceKind,
  stored: SectionOrder,
  hiddenItems: readonly string[]
): RecipeSection[][] {
  const isPhone = kind === "phone";
  const columns = isPhone ? [stored.list] : [stored.left, stored.right];
  const defaults = isPhone
    ? [DEFAULT_SECTION_ORDER.list]
    : [DEFAULT_SECTION_ORDER.left, DEFAULT_SECTION_ORDER.right];
  const seen = new Set<string>();
  const knownColumns = columns.map((column) =>
    column.filter((name) => {
      if (!isSection(name) || seen.has(name)) return false;
      seen.add(name);

      return true;
    })
  );

  return slotMissing(knownColumns, defaults).map((column) =>
    column.filter((name): name is RecipeSection => isSection(name) && !hiddenItems.includes(name))
  );
}

/** The `sectionOrder` to store after the reader rearranges: the new arrangement for `kind`. A
 * stored name it leaves unmentioned (unknown or hidden) stays after its nearest earlier stored name. */
export function withArrangedSections(
  stored: SectionOrder,
  kind: DeviceKind,
  arranged: readonly (readonly RecipeSection[])[]
): SectionOrder {
  const mentioned = new Set<string>(arranged.flat());
  const keepUnmentioned = (column: string[], index: number) => {
    const result: string[] = [...(arranged[index] ?? [])];

    column.forEach((name, at) => {
      if (mentioned.has(name) || result.includes(name)) return;

      const anchor = column
        .slice(0, at)
        .reverse()
        .find((earlier) => result.includes(earlier));

      result.splice(anchor === undefined ? 0 : result.indexOf(anchor) + 1, 0, name);
    });

    return result;
  };

  return kind === "phone"
    ? { ...stored, list: keepUnmentioned(stored.list, 0) }
    : {
        ...stored,
        left: keepUnmentioned(stored.left, 0),
        right: keepUnmentioned(stored.right, 1),
      };
}

/** What a signed-out reader has no business with: they own no rating, cookbooks or provenance. */
const NOT_SHARED: RecipeSection[] = ["rating", "cookbooks", "provenance"];

/** A Share Link's page draws the default order, whatever the visitor stored on their device. */
export const sharedPageSections = (kind: DeviceKind): RecipeSection[][] =>
  arrangedSections(kind, DEFAULT_SECTION_ORDER, []).map((column) =>
    column.filter((name) => !NOT_SHARED.includes(name))
  );
