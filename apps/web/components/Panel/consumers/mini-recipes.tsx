"use client";

import { ChangeEvent, memo, ReactNode, useEffect, useRef, useState, useTransition } from "react";
import Panel, { PanelPortal } from "@/components/Panel/Panel";
import { ActionButton } from "@/components/shared/action-button";
import {
  CompletionButtons,
  GhostText,
  useCompletionField,
} from "@/components/shared/completion-field";
import { ServingsStepper } from "@/components/shared/servings-stepper";
import { SlotDropdown } from "@/components/shared/slot-dropdown";
import MiniRecipeSkeleton from "@/components/skeleton/mini-recipe-skeleton";
import { UserIcon } from "@heroicons/react/16/solid";
import { Button, Input, Popover } from "@heroui/react";
import { useVirtualizer } from "@tanstack/react-virtual";
import { AnimatePresence, motion } from "motion/react";
import { useLocale, useTranslations } from "next-intl";

import { useSlotPlanning } from "@norish/shared-react/calendar";
import { servingsToPlan } from "@norish/shared-react/calendar/todays-meals";
import { slotTranslationKeys } from "@norish/shared-react/calendar/todays-meals";
import {
  useRandomRecipe,
  useRecipeListSubscription,
  useRecipesQuery,
} from "@norish/shared-react/recipes";
import { RecipeDashboardDTO, Slot } from "@norish/shared/contracts";
import { addBasePath } from "@norish/shared/lib/base-path";
import { completionsFor } from "@norish/shared/lib/completions";

import { useAfterPlanning } from "./after-planning";
import { showPlannedToast } from "./planned-toast";

const ESTIMATED_ITEM_HEIGHT = 88; // ~80px image + 8px padding
// How many of the top results' titles are offered as Completions.
const TOP_RESULTS = 5;

type MiniRecipesProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  date: Date;
  slot?: Slot;
};

/** The servings a row plans at, and the popover that changes them. */
function ServingsChip({
  servings,
  onChange,
}: {
  servings: number;
  onChange: (servings: number) => void;
}) {
  const t = useTranslations("groceries.panel");
  const tDetail = useTranslations("recipes.detail");

  return (
    <Popover>
      <Button
        aria-label={`${t("servings")}: ${servings}`}
        className="mr-1 shrink-0"
        size="sm"
        variant="secondary"
      >
        <UserIcon aria-hidden className="size-4" />
        {servings}
      </Button>
      <PanelPortal>
        <Popover.Content placement="bottom end">
          <Popover.Dialog className="flex items-center gap-4">
            <span className="text-sm font-medium">{t("servings")}</span>
            <ServingsStepper
              decreaseLabel={tDetail("decreaseServings")}
              increaseLabel={tDetail("increaseServings")}
              servings={servings}
              onChange={onChange}
            />
          </Popover.Dialog>
        </Popover.Content>
      </PanelPortal>
    </Popover>
  );
}

// Memoized recipe item to prevent re-renders during scroll
const MiniRecipeItem = memo(function MiniRecipeItem({
  recipe,
  onPlan,
  slot,
  servings,
  onServings,
}: {
  recipe: RecipeDashboardDTO;
  onPlan: (recipe: RecipeDashboardDTO, slot: Slot) => void;
  slot?: Slot;
  servings: number;
  onServings: (recipeId: string, servings: number) => void;
}) {
  const subtitle = (recipe.description?.trim() || "").slice(0, 140);
  const content = (
    <div className="hover:bg-surface-secondary flex cursor-pointer items-start gap-3 rounded-md px-2 py-2">
      <div className="bg-surface-tertiary relative h-20 w-20 shrink-0 overflow-hidden rounded-md">
        {recipe.image && (
          <img
            alt={recipe.name}
            className="h-full w-full object-cover"
            src={addBasePath(recipe.image)}
          />
        )}
      </div>
      <div className="flex min-w-0 flex-col">
        <div className="truncate text-base font-medium">{recipe.name}</div>
        {subtitle && <div className="text-muted truncate text-base">{subtitle}</div>}
      </div>
    </div>
  );

  // Beside the row, not in it: a press in the popover would otherwise plan the recipe.
  const withChip = (row: ReactNode) => (
    <div className="flex items-center gap-2">
      <div className="min-w-0 flex-1">{row}</div>
      <ServingsChip servings={servings} onChange={(next) => onServings(recipe.id, next)} />
    </div>
  );

  if (slot) {
    return withChip(
      <div
        className="focus-visible:ring-accent cursor-pointer rounded-md outline-none focus-visible:ring-2"
        role="button"
        tabIndex={0}
        onClick={() => onPlan(recipe, slot)}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            onPlan(recipe, slot);
            e.preventDefault();
          }
        }}
      >
        {content}
      </div>
    );
  }

  return withChip(
    <SlotDropdown ariaLabel="Choose slot" onSelectSlot={(slot) => onPlan(recipe, slot)}>
      {content}
    </SlotDropdown>
  );
});

// Virtualized recipe list using TanStack Virtual
const VirtualizedRecipeList = memo(function VirtualizedRecipeList({
  recipes,
  isLoading,
  loadMore,
  noRecipesFound,
  onPlan,
  slot,
  picked,
  onServings,
}: {
  recipes: RecipeDashboardDTO[];
  isLoading: boolean;
  loadMore: () => void;
  noRecipesFound: string;
  onPlan: (recipe: RecipeDashboardDTO, slot: Slot) => void;
  slot?: Slot;
  /** The servings changed on a row, by recipe id. */
  picked: Record<string, number>;
  onServings: (recipeId: string, servings: number) => void;
}) {
  // TanStack Virtual hands back one mutable instance, so compiled memoisation
  // would keep its first rows.
  "use no memo";

  const parentRef = useRef<HTMLDivElement>(null);
  const loadMoreTriggeredRef = useRef(false);
  const virtualizer = useVirtualizer({
    count: recipes.length,
    getScrollElement: () => parentRef.current,
    estimateSize: () => ESTIMATED_ITEM_HEIGHT,
    overscan: 5,
    getItemKey: (index) => recipes[index]?.id ?? `missing-${index}`,
  });
  const virtualItems = virtualizer.getVirtualItems();

  // Infinite scroll: trigger loadMore when near end
  useEffect(() => {
    if (virtualItems.length === 0) return;
    const lastItem = virtualItems[virtualItems.length - 1];

    if (!lastItem) return;

    // Check if we're within 3 items of the end
    const isNearEnd = lastItem.index >= recipes.length - 3;

    if (isNearEnd && !isLoading && !loadMoreTriggeredRef.current) {
      loadMoreTriggeredRef.current = true;
      loadMore();
    }
    if (!isNearEnd) {
      loadMoreTriggeredRef.current = false;
    }
  }, [virtualItems, recipes.length, isLoading, loadMore]);
  if (isLoading && !recipes.length) {
    return <MiniRecipeSkeleton />;
  }
  if (!isLoading && recipes.length === 0) {
    return (
      <div className="text-muted flex h-full items-center justify-center text-base">
        {noRecipesFound}
      </div>
    );
  }

  return (
    <div ref={parentRef} className="min-h-0 flex-1 overflow-auto">
      <div
        style={{
          height: `${virtualizer.getTotalSize()}px`,
          width: "100%",
          position: "relative",
        }}
      >
        {virtualItems.map((virtualItem) => {
          const recipe = recipes[virtualItem.index];

          if (!recipe) {
            return null;
          }

          return (
            <div
              key={virtualItem.key}
              ref={virtualizer.measureElement}
              data-index={virtualItem.index}
              style={{
                position: "absolute",
                top: 0,
                left: 0,
                width: "100%",
                transform: `translateY(${virtualItem.start}px)`,
              }}
            >
              <MiniRecipeItem
                recipe={recipe}
                servings={servingsToPlan(picked[recipe.id], recipe.servings) ?? 1}
                slot={slot}
                onPlan={onPlan}
                onServings={onServings}
              />
            </div>
          );
        })}
      </div>
    </div>
  );
});

function MiniRecipesContent({
  date,
  onOpenChange,
  onPlanned,
  slot,
}: {
  date: Date;
  onOpenChange: (open: boolean) => void;
  onPlanned: (recipeId: string, servings?: number) => void;
  slot?: Slot;
}) {
  const t = useTranslations("calendar.panel");
  const tGroceries = useTranslations("groceries.panel");
  const tDetail = useTranslations("recipes.detail");
  const [picked, setPicked] = useState<Record<string, number>>({});
  const [rawInput, setRawInput] = useState("");
  const [search, setSearch] = useState("");
  const [, startTransition] = useTransition();
  const { getRandomRecipe } = useRandomRecipe();
  const {
    recipes,
    isLoading,
    error,
    hasMore: _hasMore,
    loadMore,
  } = useRecipesQuery({
    search: search || undefined,
  });

  useRecipeListSubscription();
  const setText = (value: string) => {
    setRawInput(value);
    startTransition(() => {
      setSearch(value.trim());
    });
  };
  const handleInputChange = (e: ChangeEvent<HTMLInputElement>) => setText(e.target.value);
  const inputRef = useRef<HTMLInputElement>(null);
  const field = useCompletionField({
    value: rawInput,
    completions: completionsFor(
      rawInput,
      recipes.slice(0, TOP_RESULTS).map((recipe) => recipe.name)
    ),
    onValueChange: setText,
    inputRef,
  });
  const { isRandomLoading, planRecipe, planRandom, planNote } = useSlotPlanning({
    date,
    slot,
    getRandomRecipe,
    close: () => onOpenChange(false),
    onPlanned,
    onRandomPlanned: (planned) =>
      showPlannedToast(planned, {
        planned: t("recipePlanned", { recipe: planned.name }),
        servings: tGroceries("servings"),
        decrease: tDetail("decreaseServings"),
        increase: tDetail("increaseServings"),
      }),
  });

  if (error) {
    return (
      <div className="flex min-h-0 flex-1 flex-col gap-3">
        <Input
          placeholder={t("searchPlaceholder")}
          style={{
            fontSize: "16px",
          }}
          variant="secondary"
          value={rawInput}
          onChange={handleInputChange}
        />
        <div className="flex flex-1 items-center justify-center text-base text-red-500">
          {t("failedToLoadRecipes")}
        </div>
      </div>
    );
  }
  const showAddNote = rawInput.trim().length > 0;
  const showRandom = !showAddNote && slot !== undefined;

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      <div className="relative">
        <Input
          ref={inputRef}
          fullWidth
          placeholder={t("searchPlaceholder")}
          style={{
            fontSize: "16px",
          }}
          variant="secondary"
          value={rawInput}
          {...field.inputProps}
        />
        <GhostText field={field} testId="mini-recipes-ghost" />
      </div>
      <CompletionButtons field={field} shows="fill" />

      <AnimatePresence mode="wait">
        {showAddNote && (
          <motion.div
            key="add-note-button"
            animate={{
              opacity: 1,
              height: "auto",
              marginBottom: 0,
            }}
            exit={{
              opacity: 0,
              height: 0,
              marginBottom: 0,
            }}
            initial={{
              opacity: 0,
              height: 0,
              marginBottom: 0,
            }}
            transition={{
              duration: 0.15,
              ease: "easeInOut",
            }}
          >
            {slot ? (
              <ActionButton
                action="add"
                className="max-w-full min-w-16 justify-center"
                size="sm"
                onPress={() => planNote(rawInput)}
              >
                <span className="min-w-0 truncate">
                  {t("addNote", {
                    input: rawInput,
                  })}
                </span>
              </ActionButton>
            ) : (
              <SlotDropdown
                ariaLabel="Choose slot for note"
                onSelectSlot={(targetSlot) => planNote(rawInput, targetSlot)}
              >
                <ActionButton action="add" className="max-w-full min-w-16 justify-center" size="sm">
                  <span className="min-w-0 truncate">
                    {t("addNote", {
                      input: rawInput,
                    })}
                  </span>
                </ActionButton>
              </SlotDropdown>
            )}
          </motion.div>
        )}
        {showRandom && (
          <motion.div
            key="random-button"
            animate={{
              opacity: 1,
              height: "auto",
              marginBottom: 0,
            }}
            exit={{
              opacity: 0,
              height: 0,
              marginBottom: 0,
            }}
            initial={{
              opacity: 0,
              height: 0,
              marginBottom: 0,
            }}
            transition={{
              duration: 0.15,
              ease: "easeInOut",
            }}
          >
            <ActionButton
              fullWidth
              action="random"
              variant="secondary"
              className="max-w-full min-w-16 justify-center"
              isPending={isRandomLoading}
              size="sm"
              onPress={planRandom}
              showIcon={!isRandomLoading}
            >
              {t("randomRecipe")}
            </ActionButton>
          </motion.div>
        )}
      </AnimatePresence>

      <VirtualizedRecipeList
        isLoading={isLoading}
        loadMore={loadMore}
        noRecipesFound={t("noRecipesFound")}
        recipes={recipes}
        slot={slot}
        picked={picked}
        onPlan={(recipe, target) =>
          planRecipe(recipe, target, servingsToPlan(picked[recipe.id], recipe.servings))
        }
        onServings={(recipeId, servings) =>
          setPicked((current) => ({ ...current, [recipeId]: servings }))
        }
      />
    </div>
  );
}
export default function MiniRecipes({ open, onOpenChange, date, slot }: MiniRecipesProps) {
  const t = useTranslations("calendar.panel");
  const tSlots = useTranslations("common.slots");
  const locale = useLocale();
  // The meal being filled, so the sheet says which one: "Dinner · Wed, Oct 7".
  const title = slot
    ? `${tSlots(slotTranslationKeys[slot])} · ${new Intl.DateTimeFormat(locale, {
        weekday: "short",
        month: "short",
        day: "numeric",
      }).format(date)}`
    : t("addRecipe");
  const { afterPlanning, afterPlanningPanel } = useAfterPlanning();

  return (
    <>
      <Panel open={open} panelClassName="h-[80dvh]" title={title} onOpenChange={onOpenChange}>
        <Panel.Body fills>
          <MiniRecipesContent
            date={date}
            slot={slot}
            onOpenChange={onOpenChange}
            onPlanned={afterPlanning}
          />
        </Panel.Body>
      </Panel>
      {afterPlanningPanel}
    </>
  );
}
