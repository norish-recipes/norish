"use client";

import { useState } from "react";
import { LineRow, LinesCard } from "@/components/Panel/consumers/grocery-lines";
import Panel from "@/components/Panel/Panel";
import {
  ActionButton,
  ActionButtonGroup,
  IconActionButton,
} from "@/components/shared/action-button";
import { useUnitFormatter } from "@/hooks/use-unit-formatter";
import { useTranslations } from "next-intl";

import type { ScaledFood } from "@norish/shared-react/groceries";
import type { EditedIngredient } from "@norish/shared/lib/grocery-lines";
import {
  useAddAtOnce,
  useGroceriesPantryAndCatalogueSubscriptions,
  useGroceryLines,
} from "@norish/shared-react/groceries";
import { useIngredientIcons } from "@norish/shared-react/ingredients";
import {
  formatServings,
  useRecipeFoodsToBuy,
  useRecipeSubscription,
} from "@norish/shared-react/recipes";
import { editedIngredientOf } from "@norish/shared/lib/grocery-lines";

type MiniGroceriesProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  recipeId: string;
  /** What the panel starts at: a planned meal's own servings. */
  initialServings: number;
  originalServings: number;
  /** The Planned Meal the lines are for and follow, at the servings they are added for. */
  plannedItemId?: string;
  /**
   * Put the lines to buy on the list without showing the panel, then close:
   * what "Add ingredients to groceries" after planning does. The panel opens
   * only where it has something to say, as when the Pantry cannot be read.
   */
  addAtOnce?: boolean;
  /** Adding at once says only that it failed; see useAddAtOnce. */
  quiet?: boolean;
};

type LinesProps = {
  recipeId: string;
  initialServings: number;
  originalServings: number;
  plannedItemId?: string;
  onOpenChange: (open: boolean) => void;
};

/* Adds what the panel would have ticked, unseen; see useAddAtOnce. */
function AddAtOnce({
  recipeId,
  initialServings,
  originalServings,
  plannedItemId,
  quiet,
  onOpenChange,
  onDone,
}: LinesProps & { quiet: boolean; onDone: () => void }) {
  const { scaledIngredients, servings, isLoading } = useRecipeFoodsToBuy(
    recipeId,
    originalServings,
    initialServings
  );

  useAddAtOnce({
    lines: scaledIngredients,
    linesReady: !isLoading,
    plannedMeal: plannedItemId
      ? { id: plannedItemId, servings, mealServings: initialServings }
      : undefined,
    quiet,
    onOpenChange,
    onDone,
  });

  return null;
}

/** The panel's content, mounted while it is open: each opening starts from what is to buy. */
function MiniGroceriesContent({
  recipeId,
  initialServings,
  originalServings,
  plannedItemId,
  onOpenChange,
}: LinesProps) {
  const t = useTranslations("groceries.panel");
  const tActions = useTranslations("common.actions");
  const tDetail = useTranslations("recipes.detail");
  const { units } = useUnitFormatter();
  const [editedIngredients, setEditedIngredients] = useState<Record<string, EditedIngredient>>({});
  const { isLoading, servings, scaledIngredients, incrementServings, decrementServings } =
    useRecipeFoodsToBuy(recipeId, originalServings, initialServings);
  const {
    pantry,
    toBuy,
    inPantry,
    addTicked,
    isAdding,
    selectedCount,
    inPantrySelectedCount,
    controls,
  } = useGroceryLines(
    scaledIngredients,
    editedIngredients,
    plannedItemId ? { id: plannedItemId, servings, mealServings: initialServings } : undefined
  );

  useGroceriesPantryAndCatalogueSubscriptions();
  useRecipeSubscription(recipeId);
  useIngredientIcons(scaledIngredients.map((item) => item.ingredientId));

  const handleConfirm = () => {
    void addTicked().then((added) => added && onOpenChange(false));
  };

  const renderSection = (
    section: ScaledFood[],
    other: ScaledFood[],
    {
      name,
      selected,
      testId,
      toggleTestId,
    }: { name: string; selected: number; testId: string; toggleTestId: string }
  ) => (
    <LinesCard
      count={{ selected, total: section.length }}
      data-testid={testId}
      name={name}
      toggleAll={{
        isAll: selected === section.length,
        onPress: () => controls.toggleSection(section, other),
        testId: toggleTestId,
      }}
    >
      {section.map((item) => {
        const edited = editedIngredients[item.id];
        // An edited line shows the edit's amount and unit, null included.
        const { amount, unit } = edited ?? item;

        return (
          <LineRow
            key={item.id}
            amount={amount}
            // A line edited here is only text, so it shows no food's icon.
            ingredientId={edited ? null : (item.ingredientId ?? null)}
            isOnTheList={controls.isOnTheList(item)}
            lineId={item.id}
            name={edited?.name ?? item.ingredientName}
            stock={section === inPantry ? controls.stockOf(item) : []}
            ticked={controls.isSelected(item.id) ? "all" : "none"}
            unit={unit ?? null}
            onEdit={(lineId, text) =>
              setEditedIngredients((prev) => ({
                ...prev,
                [lineId]: editedIngredientOf(text, item, units),
              }))
            }
            onKeep={controls.canKeep(item) ? () => controls.keep(item) : undefined}
            onToggle={() => controls.toggle(item.id)}
          />
        );
      })}
    </LinesCard>
  );

  return (
    <>
      <Panel.Body>
        {isLoading ? (
          <div className="text-muted p-4 text-base">{t("loadingIngredients")}</div>
        ) : (
          <div className="flex min-h-0 flex-1 flex-col">
            {/* Servings Control */}
            <div className="mb-3 flex items-center justify-between px-1">
              <span className="text-foreground text-sm font-medium">{t("servings")}</span>
              <div className="inline-flex items-center gap-2">
                <IconActionButton
                  action="decrease"
                  className="bg-surface-secondary"
                  label={tDetail("decreaseServings")}
                  size="sm"
                  tooltipPlacement="bottom"
                  onPress={decrementServings}
                />
                <span className="min-w-8 text-center text-sm font-semibold">
                  {formatServings(servings)}
                </span>
                <IconActionButton
                  action="increase"
                  className="bg-surface-secondary"
                  label={tDetail("increaseServings")}
                  size="sm"
                  tooltipPlacement="bottom"
                  onPress={incrementServings}
                />
              </div>
            </div>

            {pantry.isUnavailable && (
              <p className="text-muted mb-2 px-1 text-xs" data-testid="pantry-unavailable">
                {t("pantryUnavailable")}
              </p>
            )}

            {scaledIngredients.length === 0 ? (
              <div className="text-muted flex flex-1 items-center justify-center text-base">
                {t("noIngredients")}
              </div>
            ) : (
              <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto pb-1">
                {toBuy.length > 0 &&
                  renderSection(toBuy, inPantry, {
                    name: t("toBuy"),
                    selected: selectedCount,
                    testId: "to-buy-section",
                    toggleTestId: "toggle-all",
                  })}
                {inPantry.length > 0 &&
                  renderSection(inPantry, toBuy, {
                    name: t("inPantry"),
                    selected: inPantrySelectedCount,
                    testId: "pantry-section",
                    toggleTestId: "toggle-all-pantry",
                  })}
              </div>
            )}
          </div>
        )}
      </Panel.Body>

      {!isLoading && scaledIngredients.length > 0 && (
        <Panel.Footer>
          <ActionButtonGroup>
            <ActionButton
              action="add"
              isDisabled={selectedCount + inPantrySelectedCount === 0 || isAdding}
              onPress={handleConfirm}
            >
              {tActions("add")}
            </ActionButton>
          </ActionButtonGroup>
        </Panel.Footer>
      )}
    </>
  );
}

export default function MiniGroceries({
  open,
  recipeId,
  onOpenChange,
  initialServings,
  originalServings,
  plannedItemId,
  addAtOnce = false,
  quiet = false,
}: MiniGroceriesProps) {
  const t = useTranslations("groceries.panel");
  // Once per mount: a panel opened because the Pantry could not be read does not add again.
  const [atOnce, setAtOnce] = useState(addAtOnce);
  const lines = { recipeId, initialServings, originalServings, plannedItemId, onOpenChange };

  return (
    <>
      {atOnce && !open ? (
        <AddAtOnce {...lines} quiet={quiet} onDone={() => setAtOnce(false)} />
      ) : null}
      <Panel open={open} title={t("addToGroceries")} onOpenChange={onOpenChange}>
        <MiniGroceriesContent key={recipeId} {...lines} />
      </Panel>
    </>
  );
}
