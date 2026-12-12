/** A card's place on the page; Info has five: notes, nutrition, classification, origin, credits. */
export type RecipeSection =
  "ingredients" | "steps" | "notes" | "nutrition" | "classification" | "origin" | "credits";

/** One part of a section, shown or not on its own. */
export type RecipeField =
  | "ingredients"
  | "steps"
  | "notes"
  | "rating"
  | "nutrition"
  | "categories"
  | "cuisines"
  | "tags"
  | "country"
  | "region"
  | "provenanceNote"
  | "author"
  | "cookbooks"
  | "source";

export type RecipeTabKey = "ingredients" | "steps" | "info";

export type RecipeTabSection = { name: RecipeSection; fields: RecipeField[] };

export type RecipeTab = { key: RecipeTabKey; sections: RecipeTabSection[] };

type Layout = readonly [RecipeSection, readonly RecipeField[]];

/** Which tab holds what, in the order both apps draw it; the desktop draws ingredients apart. */
const TABS: readonly { key: RecipeTabKey; sections: readonly Layout[] }[] = [
  { key: "ingredients", sections: [["ingredients", ["ingredients"]]] },
  { key: "steps", sections: [["steps", ["steps"]]] },
  {
    key: "info",
    sections: [
      ["notes", ["notes", "rating"]],
      ["nutrition", ["nutrition"]],
      ["classification", ["categories", "cuisines", "tags"]],
      ["origin", ["country", "region", "provenanceNote"]],
      ["credits", ["author", "cookbooks", "source"]],
    ],
  },
];

/** The Hidden Item that takes each field with it; a field not named here can't be hidden. */
const HIDDEN_BY: Partial<Record<RecipeField, string>> = {
  notes: "notes",
  rating: "rating",
  nutrition: "nutrition",
  cuisines: "provenance",
  country: "provenance",
  region: "provenance",
  provenanceNote: "provenance",
  cookbooks: "cookbooks",
};

/** What a Share Link's reader has no business with. */
const NOT_SHARED: readonly RecipeField[] = [
  "rating",
  "cookbooks",
  "cuisines",
  "country",
  "region",
  "provenanceNote",
  "author",
];

/** The recipe page's tabs, less the reader's Hidden Items and the fields `content` says have
 * nothing to show. A section left with no field, or a tab with no section, isn't drawn. */
export function recipeTabs(
  hiddenItems: readonly string[],
  {
    shared = false,
    content,
  }: { shared?: boolean; content?: Partial<Record<RecipeField, boolean>> } = {}
): RecipeTab[] {
  const draws = (field: RecipeField) => {
    const hiddenBy = HIDDEN_BY[field];

    return (
      !(hiddenBy && hiddenItems.includes(hiddenBy)) &&
      !(shared && NOT_SHARED.includes(field)) &&
      (content === undefined || content[field] === true)
    );
  };

  return TABS.map(({ key, sections }) => ({
    key,
    sections: sections
      .map(([name, fields]) => ({ name, fields: fields.filter(draws) }))
      .filter((section) => section.fields.length > 0),
  })).filter((tab) => tab.sections.length > 0);
}
