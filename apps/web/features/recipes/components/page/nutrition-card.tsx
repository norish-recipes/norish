"use client";

import { useState } from "react";
import { IngredientPanel } from "@/components/ingredients/ingredient-panel";
import {
  getNutritionData,
  NutritionBody,
  NutritionFrame,
} from "@/features/recipes/components/read-only/readonly-nutrition";
import { Chip, Skeleton } from "@heroui/react";
import { useFormatter, useTranslations } from "next-intl";

import type { LeftOutReason, WorkedOutNutrition } from "@norish/shared/lib/recipe-nutrition";
import { useHiddenItemVisibility } from "@norish/shared-react/reader";
import {
  usePageEnrichment,
  usePageRecipe,
  useWorkedOutNutrition,
} from "@norish/shared-react/recipes";
import {
  PANEL_REASONS,
  withStatedExtras,
  workedOutSources,
} from "@norish/shared/lib/recipe-nutrition";

/** Why a line was left out, in the card's words. */
const REASON_KEYS = {
  seasoning: "reasons.seasoning",
  "no-amount": "reasons.noAmount",
  "no-size": "reasons.noSize",
  "no-numbers": "reasons.noNumbers",
  "no-spoon-weight": "reasons.noSpoonWeight",
  "no-piece-weight": "reasons.noPieceWeight",
} as const satisfies Record<LeftOutReason, string>;

/**
 * Whether the Nutrition Information section has anything to show: something
 * stored, a total worked out from the lines, or a run in flight. Queued and
 * processing both render as "working"; a quiet automatic failure simply
 * leaves the panel showing whatever is there. A reader who has hidden
 * Nutrition Information sees no section at all, even mid-run — the four
 * values leave together, and enrichment keeps storing regardless.
 */
export function useNutritionSectionVisible(): boolean {
  const recipe = usePageRecipe();
  const enrichment = usePageEnrichment();
  const { showNutrition } = useHiddenItemVisibility();
  const { nutrition: workedOut, isLoading } = useWorkedOutNutrition(recipe ?? null);

  if (!recipe || !showNutrition) return false;

  return (
    getNutritionData(recipe, 1).hasData ||
    workedOut?.perServing != null ||
    isLoading ||
    enrichment.isBusy("nutrition-estimation")
  );
}

/**
 * Nutrition Information on the recipe page, following the Recipe Provenance
 * rules: the section is absent when nothing is stored, nothing can be worked
 * out and nothing is running, a run in flight renders as working rather than
 * naming its lifecycle state, and both asking for a run and seeing that one
 * failed live in the actions menu — the card itself never reports enrichment
 * state.
 *
 * What the recipe supplies always wins. Without it, the total is worked out
 * from the lines for the reader's household (ADR-0039): it says when it is
 * estimated, names the lines it could not count, and credits the datasets
 * it used. The values themselves are the shared rendering, so the macro bar
 * is one picture kept honest in one place across mobile, desktop and the
 * share page.
 */
export default function NutritionCard() {
  const recipe = usePageRecipe();
  const enrichment = usePageEnrichment();
  const isEstimatingNutrition = enrichment.isBusy("nutrition-estimation");
  const t = useTranslations("recipes.nutrition");
  const tStatus = useTranslations("common.status");
  const isVisible = useNutritionSectionVisible();
  const { nutrition: workedOut, isLoading } = useWorkedOutNutrition(recipe ?? null);
  // Independent portion state - defaults to 1 (per serving)
  const [portions, setPortions] = useState(1);

  if (!recipe || !isVisible) return null;

  const stored = getNutritionData(recipe, 1).hasData;
  const extras = withStatedExtras(recipe.nutritionExtras, workedOut);
  const shown = stored
    ? { ...recipe, ...extras }
    : workedOut?.perServing
      ? {
          calories: workedOut.perServing.calories,
          fat: workedOut.perServing.fat,
          carbs: workedOut.perServing.carbs,
          protein: workedOut.perServing.protein,
          ...extras,
        }
      : null;

  return (
    <NutritionFrame
      portions={shown && !isEstimatingNutrition ? portions : undefined}
      onPortionsChange={setPortions}
    >
      {isEstimatingNutrition ? (
        <div className="flex flex-col gap-4">
          <Skeleton className="h-12 w-32 rounded-lg" />
          <Skeleton className="h-2 w-full rounded-full" />
          <Skeleton className="h-4 w-2/3 rounded-md" />
        </div>
      ) : isLoading ? (
        <p className="text-muted text-sm" data-testid="nutrition-loading">
          {tStatus("loading")}
        </p>
      ) : shown ? (
        <NutritionBody
          badge={
            !stored && workedOut?.estimated ? (
              <Chip data-testid="nutrition-estimated" size="sm" variant="soft">
                {t("estimated")}
              </Chip>
            ) : null
          }
          details={!stored && workedOut ? <WorkedOutNotes workedOut={workedOut} /> : null}
          marked={!stored && (workedOut?.leftOut.length ?? 0) > 0}
          portions={portions}
          recipe={shown}
        />
      ) : null}
    </NutritionFrame>
  );
}

/** A worked-out total's details end: the lines it left out and why, and its sources; a line whose
 * fix is a fact in its food's panel opens that panel here, and an edit there re-reads the total. */
function WorkedOutNotes({ workedOut }: { workedOut: WorkedOutNutrition }) {
  const t = useTranslations("recipes.nutrition");
  const format = useFormatter();
  const [openIngredientId, setOpenIngredientId] = useState<string | null>(null);
  const sources = workedOutSources(workedOut, t("householdNumbers"));

  return (
    <div className="flex flex-col gap-2 text-sm">
      {workedOut.leftOut.length > 0 ? (
        <div className="flex flex-col gap-1">
          <p className="text-muted text-xs font-semibold" data-testid="nutrition-left-out-count">
            * {t("leftOut", { count: workedOut.leftOut.length })}
          </p>
          <ul className="flex flex-col gap-1" data-testid="nutrition-left-out">
            {workedOut.leftOut.map(({ lineId, name, ingredientId, reason, estimatedByAI }) => (
              <li
                key={lineId}
                className="flex flex-wrap items-baseline gap-x-2"
                data-reason={estimatedByAI ? "estimated-by-ai" : reason}
                data-testid="nutrition-left-out-line"
              >
                {ingredientId && PANEL_REASONS.has(reason) ? (
                  <button
                    className="text-accent font-medium hover:underline"
                    type="button"
                    onClick={() => setOpenIngredientId(ingredientId)}
                  >
                    {name}
                  </button>
                ) : (
                  <span>{name}</span>
                )}
                <span className="text-muted text-xs">
                  {estimatedByAI ? t("estimatedByAI") : t(REASON_KEYS[reason])}
                </span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      <p className="text-muted text-xs" data-testid="nutrition-credit">
        {t("workedOutFrom", { sources: format.list(sources, { type: "conjunction" }) })}
      </p>
      <IngredientPanel
        id={openIngredientId}
        item={null}
        open={openIngredientId !== null}
        onClose={() => setOpenIngredientId(null)}
      />
    </div>
  );
}
