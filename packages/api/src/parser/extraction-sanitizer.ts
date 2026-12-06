import type { AnyNode } from "domhandler";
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
  "dd",
  "div",
  "dl",
  "dt",
  "figcaption",
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
  "li",
  "ol",
  "p",
  "section",
  "td",
  "th",
  "tr",
  "ul",
]);

function textLength(text: string): number {
  return text.replace(/\s+/g, "").length;
}

function lineBrokenText($: cheerio.CheerioAPI, $root: cheerio.Cheerio<AnyNode>): string {
  $root.find("*").each((_, el) => {
    if (el.type === "tag" && (el.name.includes("-") || BLOCK_TAGS.has(el.name))) $(el).after("\n");
  });

  const lines = $root
    .text()
    .split("\n")
    .map((line) => line.replace(/\s+/g, " ").trim())
    .filter((line) => line.length >= 2);

  return [...new Set(lines)].join("\n");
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

    // Remove obvious non-content
    $body
      .find(
        `
      script,
      style,
      noscript,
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
    const title =
      $root.find('h1[itemprop="name"]').first().text().trim() ||
      $root.find("h1").first().text().trim();

    if (title) push(title);

    const selectors = "h2,h3,h4,h5,h6,p,li,dt,dd,figcaption";

    $root.find(selectors).each((_, el) => {
      push($(el).text());
    });

    const blockText = blocks.join("\n");

    if (textLength(blockText) >= textLength($root.text()) * MIN_BLOCK_SHARE) return blockText;

    return lineBrokenText($, $root);
  } catch {
    return "";
  }
}
