/**
 * Import Adjustments: what an import does to a parsed recipe before it is
 * saved, as the importing person chose in their Preferences — a plain title,
 * a translation into their language, and their measurement system.
 *
 * An import-pipeline step like extraction, so it lives with the parser: its
 * input is a recipe that has not been stored yet, where Recipe Enrichment
 * reads a stored one. The wording goes through one `import-adjustment` AI
 * request; the units are converted by the shared arithmetic, which rounds to
 * what a kitchen measures. Neither may cost the import: whatever fails leaves
 * the recipe as it was parsed.
 */
import { z } from "zod";

import type { FullRecipeInsertDTO, MeasurementSystem } from "@norish/shared/contracts";
import { getUserPreferences } from "@norish/db/repositories/users";
import { generateStructured } from "@norish/shared-server/ai/runtime/runtime";
import { getLocaleConfig, isAIEnabled } from "@norish/shared-server/config/server-config-loader";
import { parserLogger as log } from "@norish/shared-server/logger";
import { isHeadingText } from "@norish/shared/lib/ingredient-text";
import {
  convertMeasure,
  convertRange,
  convertStepText,
  roundMeasure,
} from "@norish/shared/lib/measurement-conversion";
import { getImportAdjustments, measurementSystemTarget } from "@norish/shared/lib/user-preferences";

type Ingredient = NonNullable<FullRecipeInsertDTO["recipeIngredients"]>[number];
type Step = NonNullable<FullRecipeInsertDTO["steps"]>[number];

/** What one import is to do: each part null or false when the person left it off. */
export interface ImportAdjustmentPlan {
  simplifyTitle: boolean;
  /** The language to translate into, by name, as a model reads it best: "German". */
  language: string | null;
  /** The measurement system to convert into. */
  system: MeasurementSystem | null;
}

const NOTHING: ImportAdjustmentPlan = { simplifyTitle: false, language: null, system: null };

/**
 * A locale's language by its English name. Norish's formal and informal
 * German are one language to a translator; an unknown code is named as it is.
 */
export function languageName(locale: string): string {
  const tag = locale.replace(/-(in)?formal$/, "");

  try {
    return new Intl.DisplayNames(["en"], { type: "language" }).of(tag) ?? tag;
  } catch {
    return tag;
  }
}

/** The Import Adjustments a person's Preferences ask of their imports. */
export async function importAdjustmentPlan(userId: string): Promise<ImportAdjustmentPlan> {
  const preferences = await getUserPreferences(userId);
  const chosen = getImportAdjustments(preferences);

  if (!chosen.simplifyTitle && !chosen.translate && !chosen.convertUnits) return NOTHING;

  // Wording is the model's work, so it waits on AI; the units do not.
  const aiEnabled = await isAIEnabled();
  const locale =
    chosen.translate && aiEnabled
      ? (preferences.locale ?? (await getLocaleConfig()).defaultLocale)
      : null;
  const target = chosen.convertUnits
    ? measurementSystemTarget(preferences.measurementSystem ?? "off")
    : null;

  return {
    simplifyTitle: chosen.simplifyTitle && aiEnabled,
    language: locale ? languageName(locale) : null,
    system: target?.system ?? null,
  };
}

// ============================================================================
// Wording
// ============================================================================

const numberedTextSchema = z
  .object({
    number: z.number().int().describe("The number shown beside the line or step."),
    text: z.string().describe("Its text, adjusted as the tasks ask."),
  })
  .strict();

/** One flat object, as OpenAI's strict mode needs. */
const importAdjustmentSchema = z
  .object({
    title: z.string().describe("The recipe's title, adjusted as the tasks ask."),
    description: z
      .string()
      .nullable()
      .describe("The description, adjusted as the tasks ask; null when none was given."),
    notes: z
      .string()
      .nullable()
      .describe("The notes, adjusted as the tasks ask; null when none were given."),
    ingredients: z
      .array(numberedTextSchema)
      .describe("Every numbered ingredient line given, by its number; empty when none were."),
    steps: z
      .array(numberedTextSchema)
      .describe("Every numbered step given, by its number; empty when none were."),
  })
  .strict();

function numbered(label: string, texts: readonly string[]): string {
  return [`${label}:`, ...texts.map((text, index) => `${index + 1}. ${text}`)].join("\n");
}

/** The answer's text for each given one, by number; the given text where the answer has none. */
function byNumber(
  given: readonly string[],
  answered: readonly { number: number; text: string }[]
): string[] {
  return given.map((original, index) => {
    const text = answered.find((one) => one.number === index + 1)?.text.trim();

    if (!text) return original;

    // A section heading stays a heading whatever the model wrote.
    return isHeadingText(original) && !isHeadingText(text) ? `# ${text}` : text;
  });
}

/**
 * The recipe with its title simplified and its wording translated, as asked.
 * Amounts and units are not sent and so cannot change; a line or step the
 * answer leaves out keeps its own text. Throws whatever the runtime throws.
 */
export async function adjustImportedWording(
  recipe: FullRecipeInsertDTO,
  { simplifyTitle, language }: Pick<ImportAdjustmentPlan, "simplifyTitle" | "language">
): Promise<FullRecipeInsertDTO> {
  if (!simplifyTitle && !language) return recipe;

  // A title is simplified from what the recipe is; only a translation needs the rest.
  const ingredients = recipe.recipeIngredients ?? [];
  const recipeSteps = recipe.steps ?? [];
  const ingredientNames = language ? ingredients.map((line) => line.ingredientName ?? "") : [];
  const stepTexts = language ? recipeSteps.map((step) => step.step) : [];

  const answer = await generateStructured({
    prompt: "import-adjustment",
    schema: importAdjustmentSchema,
    sections: [
      [
        "TASKS:",
        ...(simplifyTitle ? ["- simplify-title"] : []),
        ...(language ? [`- translate: into ${language}`] : []),
      ].join("\n"),
      `TITLE: ${recipe.name}`,
      ...(recipe.description ? [`DESCRIPTION: ${recipe.description}`] : []),
      ...(language && recipe.notes ? [`NOTES: ${recipe.notes}`] : []),
      ...(ingredientNames.length > 0 ? [numbered("INGREDIENTS", ingredientNames)] : []),
      ...(stepTexts.length > 0 ? [numbered("STEPS", stepTexts)] : []),
    ],
  });

  const title = answer.title.trim();
  const names = byNumber(ingredientNames, answer.ingredients);
  const steps = byNumber(stepTexts, answer.steps);

  return {
    ...recipe,
    name: title || recipe.name,
    ...(language
      ? {
          description: recipe.description
            ? answer.description?.trim() || recipe.description
            : recipe.description,
          notes: recipe.notes ? answer.notes?.trim() || recipe.notes : recipe.notes,
          recipeIngredients: ingredients.map((line, index) =>
            line.ingredientName ? { ...line, ingredientName: names[index] } : line
          ),
          steps: recipeSteps.map((step, index) => ({ ...step, step: steps[index]! })),
        }
      : {}),
  };
}

// ============================================================================
// Units
// ============================================================================

function convertedLine(line: Ingredient, target: MeasurementSystem): Ingredient {
  const amount = line.amount == null ? null : Number(line.amount);
  const amountMax = line.amountMax == null ? null : Number(line.amountMax);
  // No food is known before the recipe is stored, so a cup stays a volume.
  const range =
    amount != null && amountMax != null && line.unit
      ? convertRange(amount, amountMax, line.unit, target)
      : null;
  const converted =
    range ??
    (amount != null && amountMax == null && line.unit
      ? convertMeasure(amount, line.unit, target)
      : null);

  return {
    ...line,
    amount: converted ? converted.amount : amount,
    amountMax: range ? range.amountMax : amountMax,
    unit: converted ? converted.unit : line.unit,
    systemUsed: target,
  };
}

/** A line another conversion wrote in the target system, its amounts rounded as Norish rounds. */
function roundedLine(line: Ingredient): Ingredient {
  if (!line.unit) return line;

  return {
    ...line,
    amount: line.amount == null ? null : roundMeasure(Number(line.amount), line.unit),
    amountMax:
      line.amountMax == null ? line.amountMax : roundMeasure(Number(line.amountMax), line.unit),
  };
}

/**
 * The recipe shown in `target`. An AI extraction already wrote both systems,
 * so its copy in the target is shown, rounded; a recipe in one system gains a
 * converted copy of its lines and steps. Either way the system it was written
 * in is kept as its original.
 */
export function convertImportedUnits(
  recipe: FullRecipeInsertDTO,
  target: MeasurementSystem
): FullRecipeInsertDTO {
  const source = recipe.systemUsed ?? "metric";

  if (source === target) return recipe;

  const systemOf = (row: { systemUsed?: MeasurementSystem | null }) => row.systemUsed ?? source;
  const ingredients = recipe.recipeIngredients ?? [];
  const recipeSteps = recipe.steps ?? [];
  const hasCopy = ingredients.some((line) => systemOf(line) === target);

  if (hasCopy) {
    return {
      ...recipe,
      systemUsed: target,
      originalSystem: recipe.originalSystem ?? source,
      recipeIngredients: ingredients.map((line) =>
        systemOf(line) === target ? roundedLine(line) : line
      ),
    };
  }

  const lines = ingredients.filter((line) => systemOf(line) === source);
  const steps = recipeSteps.filter((step) => systemOf(step) === source);

  return {
    ...recipe,
    systemUsed: target,
    originalSystem: recipe.originalSystem ?? source,
    recipeIngredients: [...ingredients, ...lines.map((line) => convertedLine(line, target))],
    steps: [
      ...recipeSteps,
      ...steps.map((step): Step => ({
        ...step,
        step: convertStepText(step.step, target),
        systemUsed: target,
      })),
    ],
  };
}

// ============================================================================
// The step
// ============================================================================

/**
 * The parsed recipe with the importing person's Import Adjustments applied.
 * Never throws: an adjustment that fails is logged and skipped, and the
 * recipe saves as it was parsed.
 */
export async function adjustImportedRecipe(
  recipe: FullRecipeInsertDTO,
  userId: string
): Promise<FullRecipeInsertDTO> {
  const plan = await importAdjustmentPlan(userId).catch((error: unknown) => {
    log.warn({ err: error, userId }, "Could not read Import Adjustments; importing as parsed");

    return NOTHING;
  });

  let adjusted = recipe;

  // Units first: step text names its measures in the language it was written in.
  if (plan.system) {
    try {
      adjusted = convertImportedUnits(adjusted, plan.system);
    } catch (error) {
      log.warn({ err: error, userId }, "Import unit conversion failed; keeping the parsed units");
    }
  }

  if (plan.simplifyTitle || plan.language) {
    try {
      adjusted = await adjustImportedWording(adjusted, plan);
      log.info(
        { userId, from: recipe.name, to: adjusted.name, language: plan.language },
        "Adjusted an imported recipe's wording"
      );
    } catch (error) {
      log.warn({ err: error, userId }, "Import adjustment failed; keeping the parsed wording");
    }
  }

  return adjusted;
}
