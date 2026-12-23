import { describe, expect, it } from "vitest";

import {
  addWeeks,
  avatarFilenameFromImagePath,
  buildAvatarFilename,
  formatMinutesHM,
  getWeekDays,
  getWeekEnd,
  getWeekStart,
  hasNothingToCook,
  hasRecipeName,
  isAvatarFilenameForUser,
  normalizeUrl,
  parseIsoDuration,
  stripHtmlTags,
  tagsBesideCategories,
} from "@norish/shared/lib/helpers";

describe("parseIsoDuration", () => {
  it("parses hours and minutes", () => {
    expect(parseIsoDuration("PT1H30M")).toBe(90);
  });

  it("parses hours only", () => {
    expect(parseIsoDuration("PT2H")).toBe(120);
  });

  it("parses minutes only", () => {
    expect(parseIsoDuration("PT45M")).toBe(45);
  });

  it("returns undefined for invalid format", () => {
    expect(parseIsoDuration("invalid")).toBeUndefined();
  });

  it("returns undefined for empty string", () => {
    expect(parseIsoDuration("")).toBeUndefined();
  });
});

describe("formatMinutesHM", () => {
  it("formats minutes under an hour", () => {
    expect(formatMinutesHM(45)).toBe("45m");
  });

  it("formats exactly one hour", () => {
    expect(formatMinutesHM(60)).toBe("1:00h");
  });

  it("formats hours and minutes", () => {
    expect(formatMinutesHM(90)).toBe("1:30h");
  });

  it("pads minutes with zero", () => {
    expect(formatMinutesHM(65)).toBe("1:05h");
  });

  it("returns undefined for null", () => {
    expect(formatMinutesHM(undefined)).toBeUndefined();
  });

  it("returns undefined for negative", () => {
    expect(formatMinutesHM(-5)).toBeUndefined();
  });
});

describe("recipe name helpers", () => {
  it("accepts recipes with only a name", () => {
    expect(
      hasRecipeName({
        name: "Fennel Tart",
        recipeIngredients: [],
        steps: [],
      } as any)
    ).toBe(true);
  });

  it("rejects recipes without a name", () => {
    expect(
      hasRecipeName({
        name: "   ",
        recipeIngredients: [{ description: "1 fennel bulb" }],
        steps: [{ text: "Bake until golden." }],
      } as any)
    ).toBe(false);
  });

  it("finds nothing to cook only when both ingredients and steps are missing", () => {
    const recipe = { name: "Fennel Tart", recipeIngredients: [], steps: [] };
    const recipeIngredients = [
      { ingredientName: "fennel bulb", amount: 1, order: 0, systemUsed: "metric" as const },
    ];
    const steps = [{ step: "Bake until golden.", order: 1, systemUsed: "metric" as const }];

    expect(hasNothingToCook(recipe)).toBe(true);
    expect(hasNothingToCook({ ...recipe, recipeIngredients })).toBe(false);
    expect(hasNothingToCook({ ...recipe, steps })).toBe(false);
    expect(
      hasNothingToCook({
        ...recipe,
        recipeIngredients: [{ ...recipeIngredients[0]!, ingredientName: "# Sauce" }],
        steps: [{ ...steps[0]!, step: "# Sauce" }],
      })
    ).toBe(true);
  });
});

describe("stripHtmlTags", () => {
  it("removes simple HTML tags", () => {
    expect(stripHtmlTags("<p>Hello</p>")).toBe("Hello");
  });

  it("removes multiple tags", () => {
    expect(stripHtmlTags("<b>Bold</b> and <i>italic</i>")).toBe("Bold and italic");
  });

  it("keeps a lone < that opens no tag", () => {
    expect(stripHtmlTags("if a < b <b>bold</b>")).toBe("if a < b bold");
  });

  it("removes nested tags", () => {
    expect(stripHtmlTags("<div><p><span>Nested</span></p></div>")).toBe("Nested");
  });

  it("handles self-closing tags", () => {
    expect(stripHtmlTags("Line 1<br/>Line 2")).toBe("Line 1 Line 2");
  });

  it("decodes &nbsp;", () => {
    expect(stripHtmlTags("Hello&nbsp;World")).toBe("Hello World");
  });

  it("decodes &amp;", () => {
    expect(stripHtmlTags("Fish &amp; Chips")).toBe("Fish & Chips");
  });

  it("decodes &lt; and &gt;", () => {
    expect(stripHtmlTags("a &lt; b &gt; c")).toBe("a < b > c");
  });

  it("decodes &quot; and apostrophes", () => {
    expect(stripHtmlTags("&quot;test&quot; and &#39;test&#39;")).toBe("\"test\" and 'test'");
  });

  it("handles mixed content", () => {
    expect(stripHtmlTags("<p>Hello&nbsp;<b>World</b></p>")).toBe("Hello World");
  });

  it("returns plain text unchanged", () => {
    expect(stripHtmlTags("Plain text")).toBe("Plain text");
  });

  it("handles empty string", () => {
    expect(stripHtmlTags("")).toBe("");
  });

  it("trims leading and trailing whitespace", () => {
    expect(stripHtmlTags("  <p>test</p>  ")).toBe("test");
  });

  it("collapses multiple spaces into one", () => {
    expect(stripHtmlTags("<p>too    many    spaces</p>")).toBe("too many spaces");
  });

  it("normalizes newlines and tabs to single space", () => {
    expect(stripHtmlTags("line1\n\nline2\t\ttab")).toBe("line1 line2 tab");
  });

  it("decodes numeric HTML entities (&#NNN;)", () => {
    expect(stripHtmlTags("&#169; 2024")).toBe("© 2024");
  });

  it("decodes hex HTML entities (&#xHH;)", () => {
    expect(stripHtmlTags("&#x2764;")).toBe("❤");
  });

  it("decodes smart quotes and special punctuation", () => {
    expect(stripHtmlTags("&ldquo;quoted&rdquo; &mdash; test")).toBe(
      "\u201Cquoted\u201D \u2014 test"
    );
  });

  it("removes the space before closing punctuation at the end", () => {
    expect(stripHtmlTags("<p>&ldquo;Quoted &rdquo;</p>")).toBe("\u201CQuoted\u201D");
    expect(stripHtmlTags("Serve with rice (or bread )")).toBe("Serve with rice (or bread)");
    expect(stripHtmlTags("Keep the ( space ) inside")).toBe("Keep the ( space ) inside");
  });

  it("handles mixed entities and HTML tags", () => {
    expect(stripHtmlTags("<p>&ldquo;Hello&nbsp;<b>World</b>&rdquo;</p>")).toBe(
      "\u201CHello World\u201D"
    );
  });
});

describe("normalizeUrl", () => {
  it("drops trailing slashes and tracking parameters, in lower case", () => {
    expect(normalizeUrl("https://Example.com/Recipes/Soup///?utm_source=x&id=2")).toBe(
      "https://example.com/recipes/soup?id=2"
    );
    expect(normalizeUrl("https://example.com/a/b/")).toBe("https://example.com/a/b");
    expect(normalizeUrl("https://example.com/a//b")).toBe("https://example.com/a//b");
  });
});

describe("getWeekStart", () => {
  it("returns Monday for a Wednesday", () => {
    const wednesday = new Date(2024, 0, 3); // Jan 3, 2024 is Wednesday
    const monday = getWeekStart(wednesday);

    expect(monday.getDate()).toBe(1); // Jan 1, 2024 is Monday
  });

  it("returns same day for Monday", () => {
    const monday = new Date(2024, 0, 1);
    const result = getWeekStart(monday);

    expect(result.getDate()).toBe(1);
  });

  it("returns previous Monday for Sunday", () => {
    const sunday = new Date(2024, 0, 7); // Jan 7, 2024 is Sunday
    const monday = getWeekStart(sunday);

    expect(monday.getDate()).toBe(1); // Previous Monday is Jan 1
  });
});

describe("getWeekEnd", () => {
  it("returns Sunday of the same week", () => {
    const monday = new Date(2024, 0, 1);
    const sunday = getWeekEnd(monday);

    expect(sunday.getDate()).toBe(7); // Jan 7, 2024 is Sunday
  });
});

describe("getWeekDays", () => {
  it("returns exactly 7 days", () => {
    const monday = new Date(2024, 0, 1);
    const days = getWeekDays(monday);

    expect(days).toHaveLength(7);
  });

  it("starts with Monday and ends with Sunday", () => {
    const wednesday = new Date(2024, 0, 3);
    const days = getWeekDays(wednesday);

    expect(days[0].getDay()).toBe(1); // Monday
    expect(days[6].getDay()).toBe(0); // Sunday
  });
});

describe("addWeeks", () => {
  it("adds one week", () => {
    const date = new Date(2024, 0, 1);
    const result = addWeeks(date, 1);

    expect(result.getDate()).toBe(8);
  });

  it("subtracts one week", () => {
    const date = new Date(2024, 0, 15);
    const result = addWeeks(date, -1);

    expect(result.getDate()).toBe(8);
  });

  it("handles month boundary", () => {
    const date = new Date(2024, 0, 29); // Jan 29
    const result = addWeeks(date, 1);

    expect(result.getMonth()).toBe(1); // February
    expect(result.getDate()).toBe(5);
  });
});

describe("avatar filename helpers", () => {
  it("creates unique avatar filename using user id and timestamp", () => {
    expect(buildAvatarFilename("user-1", "png", 1735689600000)).toBe("user-1-1735689600000.png");
  });

  it("matches both legacy and versioned avatar filenames for a user", () => {
    expect(isAvatarFilenameForUser("user-1.png", "user-1")).toBe(true);
    expect(isAvatarFilenameForUser("user-1-1735689600000.png", "user-1")).toBe(true);
  });

  it("does not match filenames for different users", () => {
    expect(isAvatarFilenameForUser("user-10-1735689600000.png", "user-1")).toBe(false);
    expect(isAvatarFilenameForUser("other-user.png", "user-1")).toBe(false);
  });

  it("extracts the filename from an /avatars/ image path", () => {
    expect(avatarFilenameFromImagePath("/avatars/user-1-1735689600000.png")).toBe(
      "user-1-1735689600000.png"
    );
    expect(avatarFilenameFromImagePath("/avatars/user-1.webp")).toBe("user-1.webp");
  });

  it("returns null for external or missing image paths", () => {
    expect(avatarFilenameFromImagePath("https://example.com/photo.jpg")).toBeNull();
    expect(avatarFilenameFromImagePath(null)).toBeNull();
    expect(avatarFilenameFromImagePath(undefined)).toBeNull();
    expect(avatarFilenameFromImagePath("")).toBeNull();
  });

  it("rejects avatar paths with nested segments", () => {
    expect(avatarFilenameFromImagePath("/avatars/nested/file.png")).toBeNull();
  });
});

describe("tagsBesideCategories", () => {
  it("drops a tag naming one of the recipe's Categories, in any case", () => {
    expect(tagsBesideCategories(["dinner", "rice", "LUNCH"], ["Lunch", "Dinner"])).toEqual([
      "rice",
    ]);
  });

  it("compares the stored Category names, not their labels in the reader's language", () => {
    // In Dutch the header shows "Avondeten" for the Category Dinner: a tag "Dinner" still repeats it.
    const nl: Record<string, string> = { Dinner: "Avondeten" };
    const categories = ["Dinner"];
    const line = [
      ...categories.map((name) => nl[name] ?? name),
      ...tagsBesideCategories(["Dinner", "pasta"], categories),
    ];

    expect(line).toEqual(["Avondeten", "pasta"]);
  });
});
