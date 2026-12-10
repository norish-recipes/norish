import { describe, expect, it } from "vitest";

import { recipeSections } from "../recipe-sections";

describe("recipeSections", () => {
  it("draws the fixed columns", () => {
    expect(recipeSections("desktop", [])).toEqual([
      ["ingredients", "nutrition"],
      ["provenance", "notes", "steps", "rating", "cookbooks", "source"],
    ]);
  });

  it("leaves out Hidden Items, and never ingredients, steps or source", () => {
    expect(
      recipeSections("phone", ["notes", "nutrition", "ingredients", "steps", "source"])
    ).toEqual([["ingredients", "steps", "rating", "cookbooks", "provenance", "source"]]);
  });

  it("gives a Share Link no rating or cookbooks", () => {
    expect(recipeSections("phone", ["notes"], { shared: true })).toEqual([
      ["ingredients", "steps", "nutrition", "provenance", "source"],
    ]);
  });
});
