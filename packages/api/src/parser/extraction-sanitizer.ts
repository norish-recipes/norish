import type { AnyNode, Element } from "domhandler";
import * as cheerio from "cheerio";

/** An <article> with less of the page's text than this is a card (a review, a related post);
 * reading only that card would lose the recipe. */
const MIN_ARTICLE_SHARE = 0.5;

/** Below this share of the root's text, the page writes its content in elements the block
 * selectors miss (custom elements, bare <div>s), so the whole root is read instead. */
const MIN_BLOCK_SHARE = 0.5;

const BLOCK_TAGS = new Set([
  "address",
  "article",
  "blockquote",
  "caption",
  "dd",
  "details",
  "div",
  "dl",
  "dt",
  "figcaption",
  "figure",
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
  "hr",
  "li",
  "ol",
  "p",
  "pre",
  "section",
  "summary",
  "table",
  "tr",
  "ul",
]);

/** Marks on the walk's stack where a <pre> ends. */
const PRE_END = {} as AnyNode;

function textLength(text: string): number {
  return text.replace(/\s+/g, "").length;
}

function lineBrokenText($root: cheerio.Cheerio<AnyNode>): string {
  const parts: string[] = [];
  // A stack, not recursion, so deeply nested pages don't overflow. Strings close an element.
  const stack: Array<AnyNode | string> = $root.contents().toArray().reverse();
  let preDepth = 0;

  while (stack.length > 0) {
    const node = stack.pop()!;

    if (typeof node === "string") {
      parts.push(node);
    } else if (node === PRE_END) {
      preDepth--;
    } else if (node.type === "text") {
      // A line break in the source is only spacing, except inside <pre>.
      parts.push(preDepth ? node.data : node.data.replace(/\s+/g, " "));
    } else if ("children" in node) {
      const name = "name" in node ? node.name : "";

      if (name === "br") parts.push("\n");
      if (name === "td" || name === "th") stack.push(" ");
      if (name.includes("-") || BLOCK_TAGS.has(name)) {
        parts.push("\n");
        stack.push("\n");
      }
      if (name === "pre") {
        preDepth++;
        stack.push(PRE_END);
      }
      for (let i = node.children.length - 1; i >= 0; i--) stack.push(node.children[i]!);
    }
  }

  return parts
    .join("")
    .split("\n")
    .map((line) => line.replace(/\s+/g, " ").trim())
    .filter(Boolean)
    .filter((line, index, lines) => line !== lines[index - 1])
    .join("\n");
}

/** Puts the content of server-rendered shadow roots, which a browser shows, into the page. */
function unwrapShadowRoots($: cheerio.CheerioAPI, $body: cheerio.Cheerio<Element>): void {
  let $shadowRoots = $body.find("template[shadowrootmode]");

  // Selectors don't look inside a <template>, so a nested one appears once its parent is unwrapped.
  while ($shadowRoots.length > 0) {
    $shadowRoots.each((_, el) => {
      $(el).replaceWith($(el).contents().contents());
    });
    $shadowRoots = $body.find("template[shadowrootmode]");
  }
}

export function extractSanitizedBody(html: string): string {
  // Check if input looks like HTML (has tags) or is plain text
  const hasHtmlTags = /<[a-z][\s\S]*>/i.test(html);

  if (!hasHtmlTags) {
    // Plain text input - just clean up whitespace and return
    return html.replace(/\s+/g, " ").trim();
  }

  try {
    const $ = cheerio.load(html);
    const $body = $("body");

    if (!$body.length) {
      return html.replace(/\s+/g, " ").trim();
    }

    unwrapShadowRoots($, $body);

    // Remove obvious non-content
    $body
      .find(
        `
      script,
      style,
      noscript,
      template,
      select,
      svg,
      iframe,
      canvas,
      link,
      meta,
      header,
      footer,
      nav,
      aside,
      form,
      button,
      input,
      textarea
    `
      )
      .remove();

    // Without this the words on both sides of a <br> run together.
    $body.find("br").before(" ");

    const blocks: string[] = [];
    const seen = new Set<string>();

    const push = (text?: string) => {
      if (!text) return;
      const t = text.replace(/\s+/g, " ").trim();

      if (t.length < 2) return;
      if (seen.has(t)) return;

      seen.add(t);
      blocks.push(t);
    };

    // Prefer <main>, then the largest <article> if it is the page rather than a card on it
    const $main = $body.find("main").first();
    const $article = $(
      $body
        .find("article")
        .toArray()
        .sort((a, b) => textLength($(b).text()) - textLength($(a).text()))[0]
    );
    const articleIsThePage =
      $article.length > 0 &&
      textLength($article.text()) >= textLength($body.text()) * MIN_ARTICLE_SHARE;
    const $root = $main.length ? $main : articleIsThePage ? $article : $body;

    // Title
    const $named = $root.find('h1[itemprop="name"]').first();
    const $title = $named.text().trim() ? $named : $root.find("h1").first();

    push($title.text());

    const selectors = "h2,h3,h4,h5,h6,p,li,dt,dd,figcaption";

    let readLength = 0;
    let outerBlock: Element | undefined;

    $title.add($root.find(selectors)).each((_, el) => {
      const text = $(el).text();

      push(text);

      // A block inside another is part of its text, so it is not measured again.
      if (outerBlock && $.contains(outerBlock, el)) return;

      outerBlock = el;
      readLength += textLength(text);
    });

    if (readLength >= textLength($root.text()) * MIN_BLOCK_SHARE) return blocks.join("\n");

    return lineBrokenText($root);
  } catch {
    return "";
  }
}
