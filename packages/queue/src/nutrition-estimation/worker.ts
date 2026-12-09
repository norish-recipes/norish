/**
 * Nutrition Estimation Worker
 *
 * A recipe that supplies Nutrition Information of its own is estimated as
 * a whole, as before: one AI request and an atomic replacement of the group,
 * where gap-filling runs replace only while the group is still incomplete.
 *
 * A recipe that supplies none has its nutrition worked out from its lines
 * (ADR-0039), and the language model fills only the gap: it is given the
 * lines Ingredient Nutrition counts, with their numbers, and estimates the
 * lines left out, one share per line. The shares are stored apart from the
 * recipe's own group, under the lines' keys, and a reader's worked-out total
 * adds the share of each line still left out for them. A recipe whose every line counts asks
 * the model nothing. The lines are counted from the datasets' numbers, with
 * no household's correction, which is what most readers see.
 */

import type { Job } from "bullmq";

import type { RecipeEnrichmentJobData } from "@norish/queue/contracts/job-types";
import {
  clearRecipeNutritionEstimate,
  replaceRecipeNutrition,
  saveRecipeNutritionEstimate,
} from "@norish/db/repositories/recipe-enrichment";
import {
  estimateNutritionFromIngredients,
  estimateNutritionGap,
} from "@norish/shared-server/ai/enrichment/nutrition-estimator";
import { NO_CORRECTIONS } from "@norish/shared-server/ingredients/nutrition/ingredient-nutrition";
import { workOutRecipeNutrition } from "@norish/shared-server/ingredients/nutrition/recipe-nutrition";
import { createLogger } from "@norish/shared-server/logger";
import { foodsToBuy } from "@norish/shared/lib/line-foods";
import { suppliesNutrition } from "@norish/shared/lib/nutrition-macros";
import { enrichmentWriteMode } from "@norish/shared/lib/recipe-enrichment";
import { nutritionLinesOf } from "@norish/shared/lib/recipe-nutrition";

import { createWorker } from "../create-worker";
import { handleEnrichmentJobFailure, runEnrichmentJob } from "../enrichment/worker-runner";
import { reportStep } from "../job-steps";
import { QUEUE_NAMES } from "../queue-names";

const log = createLogger("worker:nutrition-estimation");

export async function processNutritionEstimationJob(
  job: Job<RecipeEnrichmentJobData>
): Promise<void> {
  await runEnrichmentJob(job, async (recipe) => {
    if (suppliesNutrition(recipe)) {
      const estimate = await estimateNutritionFromIngredients(
        recipe.name,
        recipe.servings ?? 1,
        recipe.recipeIngredients.map((ingredient) => ({
          ingredientName: ingredient.ingredientName,
          amount: ingredient.amount,
          unit: ingredient.unit,
        }))
      );

      // The estimate is complete by contract: the schema requires all four
      // values as non-negative numbers, so the runtime has already rejected —
      // and will retry — a model answer with anything missing.
      await reportStep(job, "saving");

      const mode = enrichmentWriteMode("nutrition-estimation", job.data);
      const applied = await replaceRecipeNutrition(recipe.id, estimate, mode);

      log.info(
        { recipeId: recipe.id, applied, origin: job.data.origin, mode },
        applied ? "Nutrition estimate saved" : "Nutrition estimate deferred to supplied data"
      );

      return applied;
    }

    const worked = await workOutRecipeNutrition(recipe, NO_CORRECTIONS);
    // Seasoning is left out of every total and never estimated.
    const gaps = worked?.leftOut.filter((line) => line.reason !== "seasoning") ?? [];

    if (!worked || gaps.length === 0) {
      log.info({ recipeId: recipe.id }, "Every line counts; no estimate asked for");

      return await clearRecipeNutritionEstimate(recipe.id);
    }

    // The lines as the total read them: each food of an "and" line is one, with the line's amount.
    const lineById = new Map(nutritionLinesOf(recipe, {}).map((line) => [line.id, line]));
    // The recipe line each food read is of, so the save keys its share by that line's foods.
    const recipeLineOf = new Map(
      foodsToBuy(recipe.recipeIngredients).map((food) => [food.id, food.lineId])
    );
    const shares = await estimateNutritionGap(
      recipe.name,
      recipe.servings ?? 1,
      gaps.map((named) => ({
        key: named.key,
        lineId: recipeLineOf.get(named.lineId),
        ingredientName: named.name,
        amount: lineById.get(named.lineId)?.amount ?? null,
        unit: lineById.get(named.lineId)?.unit ?? null,
      })),
      worked.counted.map((line) => {
        const counted = lineById.get(line.lineId);
        const text = [counted?.amount, counted?.unit, line.name].filter((part) => part != null);

        return { ...line, text: text.join(" ") };
      })
    );

    await reportStep(job, "saving");

    // Keyed by the lines' foods as they are at the save: a move may have re-pointed them since.
    const readFoods = new Map(
      recipe.recipeIngredients.flatMap((line) =>
        line.id
          ? [
              [
                line.id,
                line.foods?.length ? line.foods.map((f) => f.ingredientId) : [line.ingredientId],
              ],
            ]
          : []
      )
    );
    const saved = await saveRecipeNutritionEstimate(recipe.id, { lines: shares }, readFoods);

    log.info(
      { recipeId: recipe.id, saved, leftOut: gaps.length, origin: job.data.origin },
      "Nutrition estimate of the lines left out saved"
    );

    return saved;
  });
}

export function startNutritionEstimationWorker(): void {
  createWorker<RecipeEnrichmentJobData>(
    QUEUE_NAMES.NUTRITION_ESTIMATION,
    processNutritionEstimationJob,
    { onFailed: handleEnrichmentJobFailure }
  );
}
