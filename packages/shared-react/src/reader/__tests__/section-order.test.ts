import { describe, expect, it } from "vitest";

import {
  DEFAULT_SECTION_ORDER,
  DevicePreferencesSchema,
} from "@norish/shared/contracts/zod/device-preferences";

import { arrangedSections, sharedPageSections, withArrangedSections } from "../section-order";

const order = (over: Partial<typeof DEFAULT_SECTION_ORDER>) => ({
  ...DEFAULT_SECTION_ORDER,
  ...over,
});

describe("arrangedSections", () => {
  it("draws the defaults", () => {
    expect(arrangedSections("phone", DEFAULT_SECTION_ORDER, [])).toEqual([
      ["ingredients", "steps", "notes", "rating", "cookbooks", "nutrition", "provenance", "source"],
    ]);
    expect(arrangedSections("desktop", DEFAULT_SECTION_ORDER, [])).toEqual([
      ["ingredients", "nutrition"],
      ["provenance", "notes", "steps", "rating", "cookbooks", "source"],
    ]);
  });

  it("draws a saved order, across columns on desktop", () => {
    expect(
      arrangedSections(
        "desktop",
        order({
          left: ["nutrition", "steps"],
          right: ["ingredients", "notes", "rating", "cookbooks", "provenance", "source"],
        }),
        []
      )
    ).toEqual([
      ["nutrition", "steps"],
      ["ingredients", "notes", "rating", "cookbooks", "provenance", "source"],
    ]);
  });

  it("slots a never-placed section after its default neighbour", () => {
    const saved = order({
      list: ["nutrition", "steps", "ingredients", "notes", "rating", "provenance", "source"],
    });

    // Cookbooks defaults between rating and nutrition, so it follows rating.
    expect(arrangedSections("phone", saved, [])[0]).toEqual([
      "nutrition",
      "steps",
      "ingredients",
      "notes",
      "rating",
      "cookbooks",
      "provenance",
      "source",
    ]);
  });

  it("slots a never-placed first section before its next neighbour", () => {
    const saved = order({ list: ["steps", "notes"] });

    expect(arrangedSections("phone", saved, [])[0].slice(0, 3)).toEqual([
      "ingredients",
      "steps",
      "notes",
    ]);
  });

  it("slots into the column of the neighbour on desktop", () => {
    const saved = order({
      left: ["ingredients"],
      right: ["provenance", "notes", "steps", "rating", "cookbooks", "source"],
    });

    expect(arrangedSections("desktop", saved, [])[0]).toEqual(["ingredients", "nutrition"]);
  });

  it("ignores unknown names but the contract keeps them", () => {
    const saved = order({ list: ["from-the-future", ...DEFAULT_SECTION_ORDER.list] });

    expect(arrangedSections("phone", saved, [])[0]).toEqual(DEFAULT_SECTION_ORDER.list);
    expect(DevicePreferencesSchema.parse({ sectionOrder: saved }).sectionOrder.list[0]).toBe(
      "from-the-future"
    );
  });

  it("leaves out hidden sections", () => {
    expect(
      arrangedSections("phone", DEFAULT_SECTION_ORDER, ["rating", "favorites"])[0]
    ).not.toContain("rating");
  });

  it("keeps an emptied desktop column as an empty column", () => {
    const saved = order({
      left: [],
      right: [...DEFAULT_SECTION_ORDER.left, ...DEFAULT_SECTION_ORDER.right],
    });

    // Ingredients and Nutrition were placed right; nothing is slotted back left.
    expect(arrangedSections("desktop", saved, [])[0]).toEqual([]);
    expect(arrangedSections("desktop", order({ left: [], right: [] }), [])).toHaveLength(2);
  });

  it("reads a broken stored value as the default", () => {
    expect(DevicePreferencesSchema.parse({ sectionOrder: "nope" }).sectionOrder).toEqual(
      DEFAULT_SECTION_ORDER
    );
    expect(DevicePreferencesSchema.parse({}).sectionOrder).toEqual(DEFAULT_SECTION_ORDER);
  });
});

describe("withArrangedSections", () => {
  const stored = order({
    list: ["from-the-future", ...DEFAULT_SECTION_ORDER.list],
    left: ["ingredients", "left-newer", "nutrition"],
    right: ["right-newer", ...DEFAULT_SECTION_ORDER.right],
  });

  it("keeps unknown names in their desktop column and draws the new arrangement", () => {
    const written = withArrangedSections(stored, "desktop", [
      ["nutrition"],
      ["ingredients", "steps", "notes", "rating", "cookbooks", "provenance", "source"],
    ]);

    expect(written.left).toContain("left-newer");
    expect(written.right).toContain("right-newer");
    expect(written.list).toEqual(stored.list);
    expect(arrangedSections("desktop", written, [])).toEqual([
      ["nutrition"],
      ["ingredients", "steps", "notes", "rating", "cookbooks", "provenance", "source"],
    ]);
  });

  it("keeps an unknown name in the phone list and leaves the desktop columns alone", () => {
    const sections = [...DEFAULT_SECTION_ORDER.list].reverse();
    const written = withArrangedSections(stored, "phone", [sections]);

    expect(written.list).toContain("from-the-future");
    expect(written.left).toEqual(stored.left);
    expect(written.right).toEqual(stored.right);
    expect(arrangedSections("phone", written, [])).toEqual([sections]);
  });

  const sections = DEFAULT_SECTION_ORDER.list;
  const between = order({
    list: [
      "ingredients",
      "newer",
      "steps",
      "notes",
      "rating",
      "cookbooks",
      "nutrition",
      "provenance",
      "source",
    ],
  });

  it("keeps an unknown name between its stored neighbours", () => {
    const written = withArrangedSections(between, "phone", [sections]);

    expect(written.list.slice(0, 3)).toEqual(["ingredients", "newer", "steps"]);
  });

  it("moves an unknown name with the section before it", () => {
    const moved = [
      "steps",
      "ingredients",
      "notes",
      "rating",
      "cookbooks",
      "nutrition",
      "provenance",
      "source",
    ];

    expect(withArrangedSections(between, "phone", [moved]).list.slice(0, 3)).toEqual([
      "steps",
      "ingredients",
      "newer",
    ]);
  });

  it("anchors to an earlier name when the predecessor left the column", () => {
    const stored = order({ left: ["ingredients", "a", "nutrition", "newer"], right: ["steps"] });
    const written = withArrangedSections(stored, "desktop", [
      ["ingredients"],
      ["steps", "nutrition"],
    ]);

    expect(written.left).toEqual(["ingredients", "a", "newer"]);
  });

  it("keeps a hidden section's stored position", () => {
    const stored = order({ list: ["rating", ...sections.filter((s) => s !== "rating")] });
    const shown = arrangedSections("phone", stored, ["rating"]);
    const written = withArrangedSections(stored, "phone", shown);

    expect(arrangedSections("phone", written, [])[0][0]).toBe("rating");
  });

  it("stores a section moved between desktop columns once", () => {
    const written = withArrangedSections(DEFAULT_SECTION_ORDER, "desktop", [
      ["ingredients", "nutrition", "notes"],
      ["provenance", "steps", "rating", "cookbooks", "source"],
    ]);

    expect([...written.left, ...written.right].filter((n) => n === "notes")).toHaveLength(1);
  });

  it("is idempotent and leaves the other Device Kind alone", () => {
    const arranged = [["nutrition"], ["steps", "ingredients"]];
    const once = withArrangedSections(stored, "desktop", arranged);

    expect(withArrangedSections(once, "desktop", arranged)).toEqual(once);
    expect(once.list).toEqual(stored.list);
  });
});

describe("sharedPageSections", () => {
  it("draws every default section a signed-out reader may see, never a rating or cookbooks", () => {
    expect(sharedPageSections("phone", [])).toEqual([
      ["ingredients", "steps", "notes", "nutrition", "provenance", "source"],
    ]);
    expect(sharedPageSections("desktop", [])).toEqual([
      ["ingredients", "nutrition"],
      ["provenance", "notes", "steps", "source"],
    ]);
  });

  it("ignores the stored order and leaves out what the reader hid", () => {
    expect(sharedPageSections("phone", ["nutrition", "notes"])).toEqual([
      ["ingredients", "steps", "provenance", "source"],
    ]);
    expect(sharedPageSections("desktop", ["nutrition"])).toEqual([
      ["ingredients"],
      ["provenance", "notes", "steps", "source"],
    ]);
  });
});
