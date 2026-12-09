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
  (RECIPE_SECTIONS as readonly string[]).includes(name);

/** `columns` with each section in `defaults` that none holds put beside its nearest default
 * neighbour: after the one before it, else before the one after it, else at the column's start. */
function slotMissing(columns: string[][], defaults: readonly (readonly string[])[]): string[][] {
  const placed = columns.map((column) => [...column]);

  defaults.forEach((defaultColumn, home) => {
    defaultColumn.forEach((name, at) => {
      if (placed.some((column) => column.includes(name))) return;

      const before = defaultColumn.slice(0, at).reverse();
      const after = defaultColumn.slice(at + 1);
      const anchor = [...before, ...after].find((other) =>
        placed.some((column) => column.includes(other))
      );
      const column = placed.find((c) => anchor !== undefined && c.includes(anchor)) ?? placed[home];

      if (!column) return;

      const next =
        anchor === undefined ? 0 : column.indexOf(anchor) + (before.includes(anchor) ? 1 : 0);

      column.splice(next, 0, name);
    });
  });

  return placed;
}

/**
 * The sections to draw, one array per column: a single list on a phone, left and right on a
 * desktop. Unknown stored names and Hidden Items are left out, a section never placed lands by
 * its default neighbours, and an empty column stays as an empty array.
 */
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
  const known = columns.map((column) =>
    column.filter((name) => {
      if (!isSection(name) || seen.has(name)) return false;
      seen.add(name);

      return true;
    })
  );

  return slotMissing(known, defaults).map((column) =>
    column.filter((name): name is RecipeSection => isSection(name) && !hiddenItems.includes(name))
  );
}

/** The `sectionOrder` to store after the reader rearranges: the new arrangement for `kind`, with
 * each column's unknown names kept and the other Device Kind's lists untouched. */
export function withArrangedSections(
  stored: SectionOrder,
  kind: DeviceKind,
  arranged: readonly (readonly RecipeSection[])[]
): SectionOrder {
  const withUnknown = (column: string[], index: number) => [
    ...(arranged[index] ?? []),
    ...column.filter((name) => !isSection(name)),
  ];

  return kind === "phone"
    ? { ...stored, list: withUnknown(stored.list, 0) }
    : { ...stored, left: withUnknown(stored.left, 0), right: withUnknown(stored.right, 1) };
}
