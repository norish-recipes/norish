import { describe, expect, it } from "vitest";

import { markTimers, parseTimerDurations } from "@norish/shared/lib/timer-parser";

import { liftLinks, linkTarget, parseInline } from "../utils/inline-markdown";

describe("parseInline", () => {
  it("keeps plain text as one node", () => {
    expect(parseInline("Mix well")).toEqual([{ kind: "text", text: "Mix well" }]);
  });

  it("finds links, bold and italic around plain text", () => {
    expect(parseInline("Mix **well** with [salt](https://x.y) and _love_")).toEqual([
      { kind: "text", text: "Mix " },
      { kind: "bold", children: [{ kind: "text", text: "well" }] },
      { kind: "text", text: " with " },
      { kind: "link", href: "https://x.y", children: [{ kind: "text", text: "salt" }] },
      { kind: "text", text: " and " },
      { kind: "italic", children: [{ kind: "text", text: "love" }] },
    ]);
  });

  it("nests emphasis in a link label and drops images", () => {
    expect(parseInline("![pic](http://a.b/c.png)[**hot** sauce](id:abc-1)")).toEqual([
      {
        kind: "link",
        href: "id:abc-1",
        children: [
          { kind: "bold", children: [{ kind: "text", text: "hot" }] },
          { kind: "text", text: " sauce" },
        ],
      },
    ]);
  });

  it("leaves underscores inside a word alone", () => {
    expect(parseInline("use snake_case_name")).toEqual([
      { kind: "text", text: "use snake_case_name" },
    ]);
  });

  it("leaves a lone star between spaces as text, as CommonMark does", () => {
    expect(parseInline("2 * 3 * 4")).toEqual([{ kind: "text", text: "2 * 3 * 4" }]);
    expect(parseInline("a _ b _ c")).toEqual([{ kind: "text", text: "a _ b _ c" }]);
  });

  it("keeps parentheses inside a link's address", () => {
    expect(parseInline("[Foo](https://en.wikipedia.org/wiki/Foo_(bar)) now")).toEqual([
      {
        kind: "link",
        href: "https://en.wikipedia.org/wiki/Foo_(bar)",
        children: [{ kind: "text", text: "Foo" }],
      },
      { kind: "text", text: " now" },
    ]);
  });

  it("renders an escaped star or underscore without its backslash", () => {
    expect(parseInline("2 \\*3\\* and \\_x\\_")).toEqual([{ kind: "text", text: "2 *3* and _x_" }]);
  });
});

describe("linkTarget", () => {
  it("opens the web and recipes, and nothing else", () => {
    expect(linkTarget("https://x.y/z")).toEqual({ to: "web", url: "https://x.y/z" });
    expect(linkTarget("id:abc-1")).toEqual({ to: "recipe", id: "abc-1" });
    expect(linkTarget("mailto:a@b.nl")).toEqual({ to: "web", url: "mailto:a@b.nl" });
    expect(linkTarget("javascript:alert(1)")).toBeNull();
    expect(linkTarget("tel:123")).toBeNull();
  });
});

describe("liftLinks", () => {
  const timer = (href: string) => href.startsWith("norish-timer:");

  it("takes a timer out of bold and italic, the text around it keeping its style", () => {
    expect(
      liftLinks(
        parseInline("rest **for [5 min](norish-timer:0) _then [2 min](norish-timer:1)_**"),
        timer
      )
    ).toEqual([
      { kind: "text", text: "rest " },
      { kind: "bold", children: [{ kind: "text", text: "for " }] },
      { kind: "link", href: "norish-timer:0", children: [{ kind: "text", text: "5 min" }] },
      {
        kind: "bold",
        children: [
          { kind: "text", text: " " },
          { kind: "italic", children: [{ kind: "text", text: "then " }] },
        ],
      },
      { kind: "link", href: "norish-timer:1", children: [{ kind: "text", text: "2 min" }] },
    ]);
  });

  it("leaves other links where they are", () => {
    const nodes = parseInline("**[salt](https://x.y)**");

    expect(liftLinks(nodes, timer)).toEqual(nodes);
  });
});

describe("a step's timers around emphasis", () => {
  const rendered = (text: string) =>
    liftLinks(parseInline(markTimers(text, parseTimerDurations(text))), (href) =>
      href.startsWith("norish-timer:")
    );

  it("keeps a bold number before a range's dash bold, the time after it one timer", () => {
    expect(rendered("Simmer **10**–15 minutes")).toEqual([
      { kind: "text", text: "Simmer " },
      { kind: "bold", children: [{ kind: "text", text: "10" }] },
      { kind: "text", text: "–" },
      { kind: "link", href: "norish-timer:0", children: [{ kind: "text", text: "15 minutes" }] },
    ]);
    expect(rendered("Simmer 10–**15 minutes**")).toEqual([
      { kind: "text", text: "Simmer 10–" },
      { kind: "link", href: "norish-timer:0", children: [{ kind: "text", text: "15 minutes" }] },
    ]);
  });

  it("takes a time whose number alone is bold or italic as one timer, no marker left", () => {
    expect(rendered("Bake **20** minutes, rest *5* min")).toEqual([
      { kind: "text", text: "Bake " },
      { kind: "link", href: "norish-timer:0", children: [{ kind: "text", text: "20 minutes" }] },
      { kind: "text", text: ", rest " },
      { kind: "link", href: "norish-timer:1", children: [{ kind: "text", text: "5 min" }] },
    ]);
  });

  it("keeps a recipe link whole beside the time after it", () => {
    const id = "0b9c7d1e-1f2a-4b3c-9d8e-7f6a5b4c3d21";

    expect(rendered(`Stir in [Pesto](id:${id}) 10 minutes`)).toEqual([
      { kind: "text", text: "Stir in " },
      { kind: "link", href: `id:${id}`, children: [{ kind: "text", text: "Pesto" }] },
      { kind: "text", text: " " },
      { kind: "link", href: "norish-timer:0", children: [{ kind: "text", text: "10 minutes" }] },
    ]);
  });
});
