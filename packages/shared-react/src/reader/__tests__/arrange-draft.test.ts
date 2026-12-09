import { describe, expect, it } from "vitest";

import type { SectionOrder } from "@norish/shared/contracts/zod/device-preferences";
import {
  DEFAULT_SECTION_ORDER,
  DEVICE_PREFERENCE_DEFAULTS,
} from "@norish/shared/contracts/zod/device-preferences";

import type { ArrangeDraft } from "../arrange-draft";
import {
  draftColumns,
  moveSection,
  resetDraftSections,
  withDraftColumns,
  withSectionShown,
} from "../arrange-draft";

const draft = (over: Partial<ArrangeDraft> = {}): ArrangeDraft => ({
  ...DEVICE_PREFERENCE_DEFAULTS,
  ...over,
});

describe("moveSection", () => {
  it("moves within a column", () => {
    expect(moveSection([["ingredients", "steps", "notes"]], "notes", 0, 0)).toEqual([
      ["notes", "ingredients", "steps"],
    ]);
  });

  it("moves between columns, and a column may end up empty", () => {
    expect(moveSection([["ingredients"], ["notes", "steps"]], "ingredients", 1, 1)).toEqual([
      [],
      ["notes", "ingredients", "steps"],
    ]);
  });
});

describe("the draft", () => {
  it("draws every section, hidden ones in place", () => {
    const hidden = draft({ hiddenItems: ["notes"] });

    expect(draftColumns("desktop", hidden)).toEqual([
      DEFAULT_SECTION_ORDER.left,
      DEFAULT_SECTION_ORDER.right,
    ]);
  });

  it("stores a move for this kind only and keeps a name it does not know", () => {
    const sectionOrder: SectionOrder = { ...DEFAULT_SECTION_ORDER, list: ["future", "steps"] };
    const moved = withDraftColumns("phone", draft({ sectionOrder }), [
      ["nutrition", "ingredients", "steps"],
    ]);

    expect(moved.sectionOrder.list[0]).toBe("future");
    expect(moved.sectionOrder.list).toContain("nutrition");
    expect(moved.sectionOrder.left).toEqual(DEFAULT_SECTION_ORDER.left);
  });

  it("hides and shows a section as its Hidden Item, other names untouched", () => {
    const hidden = withSectionShown(draft({ hiddenItems: ["favorites"] }), "notes", false);

    expect(hidden.hiddenItems).toEqual(["favorites", "notes"]);
    expect(withSectionShown(hidden, "notes", true).hiddenItems).toEqual(["favorites"]);
    expect(withSectionShown(hidden, "notes", false)).toBe(hidden);
  });

  it("resets to the default order with every section shown, the rest left alone", () => {
    const messy = draft({
      sectionOrder: { list: ["notes"], left: ["notes"], right: [] },
      hiddenItems: ["notes", "rating", "favorites"],
      recipePageColor: "theme",
    });
    const reset = resetDraftSections("desktop", messy);

    expect(draftColumns("desktop", reset)).toEqual([
      DEFAULT_SECTION_ORDER.left,
      DEFAULT_SECTION_ORDER.right,
    ]);
    expect(reset.hiddenItems).toEqual(["favorites"]);
    expect(reset.recipePageColor).toBe("theme");
  });
});
