import { describe, expect, it } from "vitest";

import { extractSanitizedBody } from "@norish/api/parser/extraction-sanitizer";

const RECIPE = `
  <h2>Ingredients</h2>
  <ul><li>9 oz pesto burrata ravioli</li><li>2 tbsp salted butter</li></ul>
  <h2>Directions</h2>
  <p>Boil the ravioli in salted water until tender, then toss with the butter and serve warm.</p>
`;

describe("extractSanitizedBody", () => {
  it("reads the whole page when the only <article> is a review card", () => {
    const body = extractSanitizedBody(`<html><body>
      <div>${RECIPE}</div>
      <section><article><h3>Joe</h3><p>Rated 5 out of 5</p></article></section>
    </body></html>`);

    expect(body).toContain("9 oz pesto burrata ravioli");
    expect(body).toContain("Boil the ravioli");
  });

  it("keeps to an <article> that holds most of the page", () => {
    const body = extractSanitizedBody(`<html><body>
      <article>${RECIPE}</article>
      <p>Sign up for our newsletter</p>
    </body></html>`);

    expect(body).toContain("Boil the ravioli");
    expect(body).not.toContain("newsletter");
  });

  it("picks the largest <article> when a smaller one comes first", () => {
    const body = extractSanitizedBody(`<html><body>
      <article><p>Sponsored: try our new sauce</p></article>
      <article>${RECIPE}</article>
    </body></html>`);

    expect(body).toContain("Boil the ravioli");
    expect(body).not.toContain("Sponsored");
  });

  it("prefers <main> over any <article>", () => {
    const body = extractSanitizedBody(`<html><body>
      <main><div>${RECIPE}</div></main>
      <article><p>Unrelated story about something else entirely, told at great length here</p></article>
    </body></html>`);

    expect(body).toContain("Boil the ravioli");
    expect(body).not.toContain("Unrelated story");
  });

  it("reads a recipe written in custom elements", () => {
    const body = extractSanitizedBody(`<html><body><main><article>
      <tkds-headline level="1">Pink Pasta</tkds-headline>
      <tkds-headline level="2">Zutaten für 4 Personen:</tkds-headline>
      <tkds-textlist list-type="unordered">
        <tkds-textlist-item>400 Gramm Nudeln (Penne)</tkds-textlist-item><tkds-textlist-item>4 mittelgroße Rote Beten</tkds-textlist-item>
      </tkds-textlist>
      <tkds-headline level="2">Zubereitung:</tkds-headline>
      <tkds-textlist list-type="ordered">
        <tkds-textlist-item>Den Ofen auf 200 Grad vorheizen.</tkds-textlist-item>
      </tkds-textlist>
      <tkds-text><sup>*Käse enthält häufig tierisches Lab.</sup></tkds-text>
    </article></main></body></html>`);

    expect(body.split("\n")).toEqual([
      "Pink Pasta",
      "Zutaten für 4 Personen:",
      "400 Gramm Nudeln (Penne)",
      "4 mittelgroße Rote Beten",
      "Zubereitung:",
      "Den Ofen auf 200 Grad vorheizen.",
      "*Käse enthält häufig tierisches Lab.",
    ]);
  });

  it("reads a page that writes its recipe in plain <div>s", () => {
    const body = extractSanitizedBody(`<html><body><main>
      <div class="title">Pesto pasta</div>
      <div class="ingredient">9 oz pesto burrata ravioli</div>
      <div class="step">Boil the ravioli in salted water until tender.</div>
    </main></body></html>`);

    expect(body).toContain("9 oz pesto burrata ravioli");
    expect(body).toContain("Boil the ravioli");
  });

  describe("a page the block selectors miss", () => {
    const lines = (main: string) =>
      extractSanitizedBody(`<html><body><main>${main}</main></body></html>`).split("\n");

    it.each([
      [
        "an amount, unit and name on separate source lines",
        "<div><span>400</span>\n<span>g</span>\n<span>Nudeln</span></div>",
        ["400 g Nudeln"],
      ],
      ["one-character lines", "<div>2</div><div>g</div><div>salt</div>", ["2", "g", "salt"]],
      [
        "the same ingredient under two headings",
        "<div>Dough</div><div>1 tsp salt</div><div>Sauce</div><div>1 tsp salt</div>",
        ["Dough", "1 tsp salt", "Sauce", "1 tsp salt"],
      ],
      [
        "a line repeated right after itself",
        "<div>Pink pasta</div>\n<div>Pink pasta</div>\n<div>400 g pasta</div>",
        ["Pink pasta", "400 g pasta"],
      ],
      [
        "table rows",
        "<table><tr><td>400 g</td><td>pasta</td></tr><tr><th>2</th><td>eggs</td></tr></table>",
        ["400 g pasta", "2 eggs"],
      ],
      [
        "a block that starts after bare text",
        "<div>For the sauce<div>1 tsp salt</div></div>",
        ["For the sauce", "1 tsp salt"],
      ],
      [
        "lines broken with <br>",
        "2 cups flour<br>1 egg<br/>Mix it.",
        ["2 cups flour", "1 egg", "Mix it."],
      ],
      [
        "the line breaks of a <pre>",
        "<pre>2 cups flour\n<b>1 egg\n1 tsp salt</b></pre>",
        ["2 cups flour", "1 egg", "1 tsp salt"],
      ],
    ])("reads %s", (_case, main, expected) => {
      expect(lines(main)).toEqual(expected);
    });

    it("reads the whole page when nested blocks only look like half of it", () => {
      const read = lines(
        "<ul><li><h3>Our story so far</h3><p>We love pasta</p></li></ul><div>400 g pasta</div><div>2 eggs, beaten</div><div>1 tsp salt</div>"
      );

      expect(read).toContain("400 g pasta");
    });

    it("counts a repeated block as read", () => {
      const read = lines(`${"<p>Stir well</p>".repeat(4)}<div>Advertisement</div>`);

      expect(read).toEqual(["Stir well"]);
    });

    it("leaves out templates and select options, and reads shadow roots", () => {
      const read = lines(`
        <template><div>Hidden row</div></template>
        <select><option>1 serving</option><option>2 servings</option></select>
        <x-recipe><template shadowrootmode="open"><style>p { color: red }</style><nav>Menu</nav>
          <x-list><template shadowrootmode="open"><div>400 g pasta</div><div>2 eggs</div></template></x-list>
        </template></x-recipe>`);

      expect(read).toEqual(["400 g pasta", "2 eggs"]);
    });
  });

  it("keeps the words on both sides of a <br> apart in a paragraph", () => {
    const body = extractSanitizedBody("<html><body><p>2 cups flour<br>1 egg</p></body></html>");

    expect(body).toBe("2 cups flour 1 egg");
  });

  it("does not count stripped navigation towards the page", () => {
    const body = extractSanitizedBody(`<html><body>
      <nav>${"Shop Recipes Stores Pharmacy Careers ".repeat(50)}</nav>
      <article>${RECIPE}</article>
    </body></html>`);

    expect(body).toContain("Boil the ravioli");
    expect(body).not.toContain("Pharmacy");
  });
});
