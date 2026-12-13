import { describe, expect, it } from "vitest";

import { classificationValues, creditValues, filledFields, originValues } from "../info-fields";

const label = (category: string) => `<${category}>`;

describe("classificationValues", () => {
  const recipe = {
    categories: ["Dinner", "Drinks"],
    cuisines: [{ name: "Italian" }, { name: "Greek" }],
    tags: [{ name: "Quick" }, { name: "dinner" }, { name: "Spicy" }],
  };

  it("joins each list, labelling the categories and leaving out a tag that repeats one", () => {
    expect(classificationValues(["categories", "cuisines", "tags"], recipe, label)).toEqual({
      categories: "<Dinner>, <Drinks>",
      cuisines: "Italian, Greek",
      tags: "Quick, Spicy",
    });
  });

  it("gives only the fields that show", () => {
    expect(classificationValues(["tags"], recipe, label)).toEqual({
      categories: null,
      cuisines: null,
      tags: "Quick, Spicy",
    });
  });
});

describe("originValues", () => {
  const recipe = {
    originCountry: "TR",
    originCountryName: "Turkije",
    originRegion: "Anatolia",
    provenanceNote: "A winter dish.",
  };

  it("names the country as stored, else in its own language, beside the region and note", () => {
    const fields = ["country", "region", "provenanceNote"] as const;

    expect(originValues(fields, recipe, "nl")).toEqual({
      country: "Turkije",
      region: "Anatolia",
      note: "A winter dish.",
    });
    expect(originValues(fields, { originCountry: "IT" }, "nl")).toEqual({
      country: "Italia",
      region: null,
      note: null,
    });
  });

  it("gives only the fields that show", () => {
    expect(originValues(["region"], recipe, "nl")).toEqual({
      country: null,
      region: "Anatolia",
      note: null,
    });
  });
});

describe("creditValues", () => {
  const recipe = {
    author: { id: "u1", name: "Nora", image: null },
    url: "https://www.example.com/soup",
  };

  it.each(["/site-icons/soup.webp", null, undefined])(
    "pairs the host with its icon (%s)",
    (siteIcon) => {
      expect(creditValues(["author", "source"], { ...recipe, siteIcon })).toEqual({
        author: { id: "u1", name: "Nora", image: null },
        source: {
          url: "https://www.example.com/soup",
          host: "example.com",
          icon: siteIcon ?? null,
        },
      });
    }
  );

  it.each([
    { why: "hidden fields", fields: [], from: recipe },
    {
      why: "a nameless author and no source",
      fields: ["author", "source"] as const,
      from: { author: { name: null }, url: null, siteIcon: "/site-icons/soup.webp" },
    },
  ])("gives nothing for $why", ({ fields, from }) => {
    expect(creditValues(fields, from)).toEqual({ author: null, source: null });
  });
});

describe("filledFields", () => {
  it("drops the fields without a value, keeping the order", () => {
    expect(
      filledFields([
        { label: "Country", value: "Italia" },
        { label: "Region", value: null },
        { label: "Tags", value: "Quick" },
      ])
    ).toEqual([
      { label: "Country", value: "Italia" },
      { label: "Tags", value: "Quick" },
    ]);
  });
});
