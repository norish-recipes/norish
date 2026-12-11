export type RecipeSection =
  | "ingredients"
  | "steps"
  | "notes"
  | "nutrition"
  | "provenance"
  | "source"
  | "cookbooks"
  | "rating";

export type RecipeTabKey = "ingredients" | "steps" | "info";

export type RecipeTab = { key: RecipeTabKey; sections: RecipeSection[] };

/** Which tab holds what, in the order both apps draw it; the desktop draws ingredients apart. */
const TABS: readonly { key: RecipeTabKey; sections: readonly RecipeSection[] }[] = [
  { key: "ingredients", sections: ["ingredients"] },
  { key: "steps", sections: ["steps"] },
  { key: "info", sections: ["notes", "nutrition", "provenance", "source", "cookbooks", "rating"] },
];

/** The sections a reader can hide; each is its own Hidden Item's name. */
const HIDEABLE: readonly RecipeSection[] = [
  "notes",
  "nutrition",
  "provenance",
  "cookbooks",
  "rating",
];

/** What a Share Link's reader has no business with: they own no cookbooks and cannot rate. */
const NOT_SHARED: readonly RecipeSection[] = ["cookbooks", "rating"];

/** The recipe page's tabs, less the reader's Hidden Items and the sections `content` says have
 * nothing to show. A tab left with no section isn't drawn. */
export function recipeTabs(
  hiddenItems: readonly string[],
  {
    shared = false,
    content,
  }: { shared?: boolean; content?: Partial<Record<RecipeSection, boolean>> } = {}
): RecipeTab[] {
  const draws = (section: RecipeSection) =>
    !(HIDEABLE.includes(section) && hiddenItems.includes(section)) &&
    !(shared && NOT_SHARED.includes(section)) &&
    (content === undefined || content[section] === true);

  return TABS.map(({ key, sections }) => ({ key, sections: sections.filter(draws) })).filter(
    (tab) => tab.sections.length > 0
  );
}
