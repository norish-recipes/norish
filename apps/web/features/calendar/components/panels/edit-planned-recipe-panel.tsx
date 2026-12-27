"use client";

import type { DateValue } from "@internationalized/date";
import type { Key } from "react";
import { useState } from "react";
import Link from "next/link";
import { PlannedItemThumbnail } from "@/components/calendar/planned-item-thumbnail";
import { Panel, PanelPortal } from "@/components/Panel/Panel";
import {
  ActionButton,
  ActionButtonGroup,
  IconActionButton,
} from "@/components/shared/action-button";
import { PanelDateField } from "@/components/shared/panel-date-field";
import { ServingsStepper } from "@/components/shared/servings-stepper";
import { plannedRecipePath } from "@/lib/planned-recipe-path";
import { ArrowTopRightOnSquareIcon, ShoppingCartIcon } from "@heroicons/react/16/solid";
import { Label, ListBox, Select } from "@heroui/react";
import { parseDate } from "@internationalized/date";
import { useTranslations } from "next-intl";

import type { PlannedItemFromQuery } from "@norish/shared/contracts";
import { useCalendarMutations } from "@norish/shared-react/calendar";
import { isRecipeItem, isRecipeOutOfView } from "@norish/shared-react/calendar/todays-meals";
import { useMayUseRecipe } from "@norish/shared-react/recipes";
import { Slot } from "@norish/shared/contracts";

const SLOTS: Slot[] = ["Breakfast", "Lunch", "Dinner", "Snack"];

type EditPlannedRecipePanelProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  item: PlannedItemFromQuery;
  /** Opens the planned recipe's Share Links in place of this panel. */
  onShare: () => void;
  /** Opens the groceries for the meal in place of this panel. */
  onGroceries: () => void;
};
export function EditPlannedRecipePanel({
  open,
  onOpenChange,
  item,
  onShare,
  onGroceries,
}: EditPlannedRecipePanelProps) {
  const { id: itemId, date, slot } = item;
  const mealServings = item.servings ?? 1;
  const recipeName = item.recipeName ?? "";
  const recipeId = isRecipeItem(item) ? item.recipeId : null;
  const { planRecipe, deleteItem, moveItem, saveItem } = useCalendarMutations();
  // A Share Link and a new entry need use of the recipe; a view-only one is still moved.
  const usable = useMayUseRecipe(recipeId) ? recipeId : null;
  const [selectedDate, setSelectedDate] = useState<DateValue>(() => parseDate(date));
  const [selectedSlot, setSelectedSlot] = useState<Slot>(slot);
  const [servings, setServings] = useState(mealServings);
  const [seededFrom, setSeededFrom] = useState({ open, date, slot, mealServings });
  const t = useTranslations("calendar.editPlannedRecipe");
  const tSlots = useTranslations("common.slots");
  const tActions = useTranslations("common.actions");
  const tTimeline = useTranslations("calendar.timeline");
  const tRecipeActions = useTranslations("recipes.actions");
  const tDetail = useTranslations("recipes.detail");
  const tGroceries = useTranslations("groceries.panel");

  if (
    seededFrom.open !== open ||
    seededFrom.date !== date ||
    seededFrom.slot !== slot ||
    seededFrom.mealServings !== mealServings
  ) {
    setSeededFrom({ open, date, slot, mealServings });
    if (open) {
      setServings(mealServings);
      setSelectedDate(parseDate(date));
      setSelectedSlot(slot);
    }
  }
  const handleSave = () => {
    const newDateStr = selectedDate.toString();
    const locationChanged = newDateStr !== date || selectedSlot !== slot;

    // One write: a second one would carry the version the first has just used.
    if (servings !== mealServings) {
      saveItem(itemId, {
        servings,
        ...(locationChanged ? { date: newDateStr, slot: selectedSlot } : {}),
      });
    } else if (locationChanged) {
      moveItem(itemId, newDateStr, selectedSlot, 0);
    }
    onOpenChange(false);
  };
  const handleDelete = () => {
    deleteItem(itemId);
    onOpenChange(false);
  };
  const handleDuplicate = (id: string) => {
    planRecipe(
      selectedDate.toString(),
      selectedSlot,
      id,
      servings === item.recipeServings ? undefined : servings
    );
  };
  const handleSlotChange = (value: Key | null) => {
    if (value) {
      setSelectedSlot(value.toString() as Slot);
    }
  };

  return (
    <Panel open={open} title={t("title")} onOpenChange={onOpenChange}>
      <Panel.Body sections>
        {recipeId ? (
          <Link
            className="focus-visible:ring-accent group flex items-center gap-3 rounded-xl p-2 outline-none focus-visible:ring-2"
            href={plannedRecipePath({ ...item, recipeId })}
            onClick={() => onOpenChange(false)}
          >
            <PlannedItemThumbnail
              alt={recipeName}
              image={item.recipeImage ?? null}
              itemType="recipe"
              size="md"
            />
            <div className="flex min-w-0 flex-1 flex-col">
              <span className="text-foreground truncate text-base font-medium">{recipeName}</span>
              <span className="text-accent flex items-center gap-1 text-sm group-hover:underline">
                {tTimeline("goToRecipe")}
                <ArrowTopRightOnSquareIcon className="h-3.5 w-3.5" />
              </span>
            </div>
          </Link>
        ) : isRecipeOutOfView(item) ? (
          <div className="flex items-center gap-3 p-2" data-testid="planned-recipe-title-only">
            <PlannedItemThumbnail alt={recipeName} image={null} itemType="recipe" size="md" />
            <span className="text-foreground min-w-0 flex-1 truncate text-base font-medium">
              {recipeName}
            </span>
          </div>
        ) : null}

        <DateAndSlotFields
          selectedDate={selectedDate}
          selectedSlot={selectedSlot}
          onSelectDate={setSelectedDate}
          onSelectSlot={handleSlotChange}
        />
        {item.itemType === "recipe" ? (
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium">{tGroceries("servings")}</span>
            <ServingsStepper
              decreaseLabel={tDetail("decreaseServings")}
              increaseLabel={tDetail("increaseServings")}
              servings={servings}
              onChange={setServings}
            />
          </div>
        ) : null}
      </Panel.Body>
      <Panel.Footer>
        <ActionButtonGroup
          start={
            <ActionButton action="delete" onPress={handleDelete}>
              {tActions("delete")}
            </ActionButton>
          }
        >
          {recipeId ? (
            <IconActionButton
              action="add"
              icon={ShoppingCartIcon}
              label={tDetail("addToGroceries")}
              variant="tertiary"
              onPress={onGroceries}
            />
          ) : null}
          {usable ? (
            <IconActionButton action="share" label={tRecipeActions("share")} onPress={onShare} />
          ) : null}
          {usable ? (
            <ActionButton action="duplicate" onPress={() => handleDuplicate(usable)}>
              {tActions("duplicate")}
            </ActionButton>
          ) : null}
          <ActionButton action="save" onPress={handleSave}>
            {tActions("save")}
          </ActionButton>
        </ActionButtonGroup>
      </Panel.Footer>
    </Panel>
  );
}

/**
 * Its own component so the portal container is read from inside the Panel — a
 * hook called in the Panel's parent sees no panel at all.
 */
export function DateAndSlotFields({
  selectedDate,
  selectedSlot,
  onSelectDate,
  onSelectSlot,
}: {
  selectedDate: DateValue;
  selectedSlot: Slot;
  onSelectDate: (date: DateValue) => void;
  onSelectSlot: (value: Key | null) => void;
}) {
  const t = useTranslations("calendar.editPlannedRecipe");
  const tSlots = useTranslations("common.slots");

  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <PanelDateField
        isRequired
        label={t("date")}
        name="planned-recipe-date"
        value={selectedDate}
        onChange={(d) => d && onSelectDate(d)}
      />
      <Select
        className="w-full"
        value={selectedSlot}
        variant="secondary"
        onChange={(value) => onSelectSlot(value)}
      >
        <Label>{t("slot")}</Label>
        <Select.Trigger>
          <Select.Value />
          <Select.Indicator />
        </Select.Trigger>
        <PanelPortal>
          <Select.Popover>
            <ListBox>
              {SLOTS.map((s) => (
                <ListBox.Item key={s} id={s} textValue={tSlots(s.toLowerCase())}>
                  {tSlots(s.toLowerCase())}
                  <ListBox.ItemIndicator />
                </ListBox.Item>
              ))}
            </ListBox>
          </Select.Popover>
        </PanelPortal>
      </Select>
    </div>
  );
}
