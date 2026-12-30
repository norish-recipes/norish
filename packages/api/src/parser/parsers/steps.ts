/**
 * Steps/instructions parsing for JSON-LD recipe normalization.
 *
 * Handles Schema.org HowToStep, HowToSection, HowToDirection, and ListItem structures.
 * Extracts section headings as `# Section Name` format for frontend rendering.
 * A step's `image` is kept as photo URLs for the step, downloaded by `downloadStepImages`.
 */

import { decode } from "html-entities";

import type { MeasurementSystem } from "@norish/shared/contracts/dto/recipe";
import { parserLogger as log } from "@norish/shared-server/logger";
import { downloadStepImage, normalizeJsonLdImages } from "@norish/shared-server/media/storage";
import { MAX_STEP_IMAGES } from "@norish/shared/contracts/zod";

/** Few at once: each photo may be 10 MB and is held in memory while it is converted. */
const STEP_IMAGES_AT_ONCE = 3;
/** No photo starts after this, so a slow site can't hold an import for long. */
const STEP_IMAGES_TIME_BUDGET_MS = 60_000;

export interface ParsedStep {
  step: string;
  systemUsed: MeasurementSystem;
  order: number;
  /** Photo URLs from the step's JSON-LD `image`, not yet downloaded. */
  imageUrls: string[];
}

export interface StepWithImages {
  step: string;
  systemUsed: MeasurementSystem;
  order: number;
  images: { image: string; order: number }[];
}

/** A step's text with the photo URLs its JSON-LD node carries. */
interface CollectedStep {
  text: string;
  imageUrls: string[];
}

/**
 * Determine the @type of a JSON-LD node (case-insensitive).
 */
function getNodeType(node: Record<string, unknown>): string {
  const typeField = node["@type"] ?? node.type;

  if (Array.isArray(typeField)) {
    return typeField.map((v) => String(v).toLowerCase()).join(",");
  }

  return typeof typeField === "string" ? typeField.toLowerCase() : "";
}

/**
 * Check if a node type indicates a step-like element.
 */
function isStepType(type: string): boolean {
  return type.includes("howtostep") || type.includes("howtodirection") || type.includes("listitem");
}

/**
 * Check if a node type indicates a section/group element.
 */
function isSectionType(type: string): boolean {
  return type.includes("howtosection");
}

/** "Step 1" in the languages Norish speaks: the page numbering a step, not naming or being one. */
const STEP_NUMBER =
  /^(?:(?:step|schritt|étape|etape|paso|passo|passaggio|stap|trinn?|steg|krok|vaihe|шаг|крок|стъпка|الخطوة)\s*)?#?\p{Nd}+(?:\.?\s*(?:lépés|단계))?\s*[.:)]?$/iu;

/** Letters and digits only, so punctuation never tells a name from the text it repeats. */
const lettersOf = (text: string): string => text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");

/** Whether a step's name says no more than its text: the same words, whole or cut off with "…". */
function repeatsText(name: string, text: string): boolean {
  const [nameLetters, textLetters] = [lettersOf(name), lettersOf(text)];

  return /(?:\.\.|…)$/.test(name)
    ? textLetters.startsWith(nameLetters)
    : textLetters === nameLetters;
}

/**
 * Extract text content from a node, checking text and name fields.
 *
 * For HowToStep nodes with both name and text, combines them as:
 * "**Name:** Text content" to render the step name as bold, unless the name
 * only numbers the step or repeats its text.
 *
 * Examples:
 * - { name: "Prep", text: "Chop vegetables" } => "**Prep:** Chop vegetables"
 * - { name: "Step 1", text: "Mix ingredients" } => "Mix ingredients"
 * - { text: "Mix ingredients" } => "Mix ingredients"
 * - { name: "Roll" } => "Roll"
 */
function extractTextFromNode(node: Record<string, unknown>): string | null {
  // Check for nested item object
  const item =
    node.item && typeof node.item === "object" ? (node.item as Record<string, unknown>) : undefined;

  // Extract and trim text field (convert empty strings to undefined)
  const rawText =
    typeof node.text === "string"
      ? decode(node.text).trim()
      : item && typeof item.text === "string"
        ? decode(item.text).trim()
        : undefined;
  const text = rawText || undefined;

  // Extract and trim name field (convert empty strings to undefined)
  const rawName =
    typeof node.name === "string"
      ? decode(node.name).trim()
      : item && typeof item.name === "string"
        ? decode(item.name).trim()
        : undefined;
  const name = rawName && !STEP_NUMBER.test(rawName) ? rawName : undefined;

  // If both name and text exist (non-empty), combine as "**Name:** Text"
  if (name && text && !repeatsText(name, text)) {
    return `**${name}:** ${text}`;
  }

  // Otherwise return whichever one exists (text preferred over name)
  return text ?? name ?? null;
}

function imageUrlsOf(node: Record<string, unknown>): string[] {
  return normalizeJsonLdImages(node.image).map((candidate) => candidate.url);
}

/**
 * Collect all steps from JSON-LD recipeInstructions.
 *
 * This function recursively traverses the instruction structure, handling:
 * - Plain strings
 * - Arrays of instructions
 * - HowToStep objects
 * - HowToSection objects (extracted as `# Section Name` headings)
 * - HowToDirection objects
 * - ListItem objects
 * - Nested itemListElement and item properties
 *
 * @param node - The recipeInstructions node from JSON-LD
 * @returns Array of raw step strings (including heading strings prefixed with #)
 */
export function collectSteps(node: unknown): string[] {
  return collectStepsWithImages(node).map((s) => s.text);
}

/**
 * Like `collectSteps`, with each step's photo URLs. A section's photos go to
 * its first step, since a heading row has none.
 */
function collectStepsWithImages(node: unknown): CollectedStep[] {
  const rawSteps: CollectedStep[] = [];
  let pendingSectionImages: string[] = [];

  const push = (text: string, imageUrls: string[]): void => {
    rawSteps.push({ text, imageUrls: [...pendingSectionImages, ...imageUrls] });
    pendingSectionImages = [];
  };

  const visit = (current: unknown): void => {
    if (!current) return;

    // Handle plain strings
    if (typeof current === "string") {
      const s = decode(current).trim();

      // recipe-scrapers gives a step named "Step 1" as that line, then its text.
      if (s && !STEP_NUMBER.test(s)) push(s, []);

      return;
    }

    // Handle arrays
    if (Array.isArray(current)) {
      current.forEach(visit);

      return;
    }

    // Handle objects
    if (typeof current === "object") {
      const obj = current as Record<string, unknown>;
      const type = getNodeType(obj);

      // Check if this is a section with a name - extract as heading
      if (isSectionType(type)) {
        const sectionName = typeof obj.name === "string" ? decode(obj.name).trim() : null;

        // Add section name as a heading (prefixed with #)
        if (sectionName) {
          rawSteps.push({ text: `# ${sectionName}`, imageUrls: [] });
        }

        pendingSectionImages.push(...imageUrlsOf(obj));

        // Continue to process children (itemListElement, etc.)
        if (obj.itemListElement) visit(obj.itemListElement);
        if (obj.item) visit(obj.item);

        pendingSectionImages = [];

        return;
      }

      // Extract text content from the node
      const text = extractTextFromNode(obj);

      if (text) {
        // Only push as a step if it's a step-like type OR has no nested content
        if (isStepType(type) || (!obj.itemListElement && !obj.item)) {
          push(text, imageUrlsOf(obj));
        }
      } else if (obj.itemListElement || obj.item) {
        // A step that is only a number leaves its photos to the first direction inside it.
        pendingSectionImages.push(...imageUrlsOf(obj));
      }

      // Recurse into nested structures
      if (obj.itemListElement) visit(obj.itemListElement);
      if (obj.item) visit(obj.item);
    }
  };

  visit(node);

  return rawSteps;
}

/**
 * Drops repeated steps, ignoring case; a dropped one's photos join the step it repeats.
 * Headings (starting with #) may repeat.
 */
function deduplicateStepsWithImages(rawSteps: CollectedStep[]): CollectedStep[] {
  const kept = new Map<string, CollectedStep>();
  const result: CollectedStep[] = [];

  for (const s of rawSteps) {
    const trimmed = s.text?.trim();

    if (!trimmed) continue;

    // Don't deduplicate headings - they're structural
    if (trimmed.startsWith("#")) {
      result.push(s);
      continue;
    }

    const key = trimmed.toLowerCase();
    const first = kept.get(key);

    if (first) {
      first.imageUrls = [...new Set([...first.imageUrls, ...s.imageUrls])];
      continue;
    }

    const step = { text: s.text, imageUrls: [...new Set(s.imageUrls)] };

    kept.set(key, step);
    result.push(step);
  }

  return result;
}

/**
 * Parse recipe instructions from JSON-LD into normalized step objects.
 *
 * @param recipeInstructions - The recipeInstructions field from JSON-LD
 * @param systemUsed - The measurement system to assign to steps
 * @returns Array of parsed step objects with order
 */
export function parseSteps(
  recipeInstructions: unknown,
  systemUsed: MeasurementSystem
): ParsedStep[] {
  const rawSteps = collectStepsWithImages(recipeInstructions);
  const deduplicated = deduplicateStepsWithImages(rawSteps);

  return deduplicated.map(({ text, imageUrls }, i) => ({
    step: text,
    systemUsed,
    order: i + 1,
    imageUrls,
  }));
}

/**
 * Download each step's first `MAX_STEP_IMAGES` photos into the recipe's step folder. A photo that
 * fails is left out, and one several steps repeat (often the dish itself) stays on the first.
 */
export async function downloadStepImages(
  steps: ParsedStep[],
  recipeId: string
): Promise<StepWithImages[]> {
  const urls = new Set<string>();
  const urlsPerStep = steps.map(({ imageUrls }) => {
    const own = imageUrls.filter((url) => !urls.has(url)).slice(0, MAX_STEP_IMAGES);

    own.forEach((url) => urls.add(url));

    return own;
  });

  const queue = [...urls];
  const stored = new Map<string, string>();
  const deadline = Date.now() + STEP_IMAGES_TIME_BUDGET_MS;
  let next = 0;

  const downloadNext = async (): Promise<void> => {
    while (next < queue.length && Date.now() < deadline) {
      const url = queue[next++]!;

      try {
        stored.set(url, await downloadStepImage(url, recipeId));
      } catch (err) {
        log.debug({ url, err }, "Failed to download step image, skipping it");
      }
    }
  };

  await Promise.all(
    Array.from({ length: Math.min(STEP_IMAGES_AT_ONCE, queue.length) }, () => downloadNext())
  );

  if (next < queue.length) {
    log.warn({ recipeId, skipped: queue.length - next }, "Step photos took too long, skipped some");
  }

  // Removing a photo from a step deletes its file, so two steps never share one.
  const used = new Set<string>();

  return steps.map(({ imageUrls: _imageUrls, ...step }, i) => {
    const images: StepWithImages["images"] = [];

    for (const url of urlsPerStep[i]!) {
      const image = stored.get(url);

      if (!image || used.has(image)) continue;
      used.add(image);
      images.push({ image, order: images.length });
    }

    return { ...step, images };
  });
}
