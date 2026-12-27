import React from "react";
import { Card, CardRow } from "@/components/card";
import { MealServingsRow } from "@/components/meal-servings";
import { destructiveAction } from "@/components/modal-header";
import { PlanPicker } from "@/components/plan-block";
import { PlannedItemSkeleton } from "@/components/planned-item-skeleton";
import { PlannedThumb } from "@/components/planned-thumb";
import { Sheet, SheetBody } from "@/components/sheet";
import { SheetInput } from "@/components/sheet-input";
import { useCloseWhenGone } from "@/hooks/use-close-when-gone";
import { useConfirmRemovePlanned } from "@/hooks/use-confirm-remove-planned";
import { usePlannedItemSheet } from "@/hooks/use-planned-item-sheet";
import { mealGroceriesParams } from "@/lib/add-to-groceries";
import { openAfterSheet, useSheetPresenting } from "@/lib/after-sheet";
import { recipeRoute, TAB_ROUTES } from "@/lib/tab-routes";
import { useLocalSearchParams, useRouter } from "expo-router";
import { TextField } from "heroui-native";
import { useIntl } from "react-intl";

import type { PlannedItemFromQuery } from "@norish/shared/contracts";
import {
  useCalendarRangeQuery,
  usePlannedItemText,
  usePlanRights,
} from "@norish/shared-react/calendar";
import {
  isRecipeItem,
  isRecipeOutOfView,
  ownServings,
} from "@norish/shared-react/calendar/todays-meals";
import { useMayUseRecipe } from "@norish/shared-react/recipes";

/** An own entry's sheet: a draft of its text, day and slot that Save writes as one change, its
 * recipe, groceries, Share Links and Remove. A shared plan's entry closes it, offering nothing. */
export function PlannedItemScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { calendarData, isRead } = useCalendarRangeQuery();
  const items = Object.values(calendarData).flat();
  const item = items.find((candidate) => candidate.id === id);
  const rights = usePlanRights();
  const mine = item !== undefined && rights.ofEntry(item).canChange;
  const gone = isRead && !rights.isLoading && !mine;

  const sheet = useSheetPresenting();

  useCloseWhenGone(gone);

  return item && mine ? (
    <PlannedItemSheet item={item} sheet={sheet} />
  ) : (
    <PlannedItemSkeleton name="planned-item" />
  );
}

function PlannedItemSheet({ item, sheet }: { item: PlannedItemFromQuery; sheet: string }) {
  const intl = useIntl();
  const router = useRouter();
  const confirmRemove = useConfirmRemovePlanned();
  const { title, subtitle } = usePlannedItemText()(item);
  const { draft, changes, setTitle, setServings, save, saveAndClose, confirm, fields } =
    usePlannedItemSheet(item);
  const recipeId = isRecipeItem(item) ? item.recipeId : null;
  const outOfView = isRecipeOutOfView(item);
  // A Share Link needs use of the recipe; a view-only one is still moved and removed.
  const usable = useMayUseRecipe(recipeId);

  return (
    <Sheet
      confirm={confirm}
      name="planned-item"
      secondary={[
        ...(recipeId
          ? [
              {
                label: intl.formatMessage({ id: "navbar.nav.groceries" }),
                symbol: "cart",
                // Saved first, as Save does, so nothing changed here is lost.
                onPress: () => {
                  save();
                  router.replace({
                    pathname: TAB_ROUTES.calendar.addToGroceries,
                    params: mealGroceriesParams({
                      recipeId,
                      servings: draft.servings,
                      plannedItemId: item.id,
                    }),
                  });
                },
              } as const,
              ...(usable
                ? [
                    {
                      label: intl.formatMessage({ id: "recipes.actions.shareLink" }),
                      symbol: "link",
                      onPress: () =>
                        router.replace({
                          pathname: TAB_ROUTES.calendar.share,
                          params: { id: item.id },
                        }),
                    } as const,
                  ]
                : []),
            ]
          : []),
        destructiveAction(intl.formatMessage({ id: "common.actions.remove" }), () =>
          confirmRemove(item)
        ),
      ]}
      title={
        recipeId || outOfView
          ? intl.formatMessage({ id: "calendar.editPlannedRecipe.title" })
          : title
      }
    >
      <SheetBody>
        {recipeId ? (
          <Card>
            <CardRow
              first
              hint={subtitle || undefined}
              label={title}
              labelLines={1}
              media={<PlannedThumb className="size-10 rounded-xl" item={item} />}
              testID="planned-item-recipe"
              onPress={() => {
                openAfterSheet(sheet, () =>
                  router.push(recipeRoute(recipeId, "recipe", ownServings(item)))
                );
              }}
            />
          </Card>
        ) : outOfView ? (
          <Card>
            <CardRow first label={title} testID="planned-item-recipe-title-only" />
          </Card>
        ) : (
          <TextField>
            <SheetInput
              accessibilityLabel={intl.formatMessage({ id: "calendar.editNote.noteLabel" })}
              placeholder={intl.formatMessage({ id: "calendar.editNote.notePlaceholder" })}
              returnKeyType="done"
              testID="planned-item-note"
              value={draft.title}
              onChangeText={setTitle}
              onSubmitEditing={changes ? saveAndClose : undefined}
            />
          </TextField>
        )}
        <PlanPicker {...fields} testID="planned-item" />
        {draft.servings ? (
          <MealServingsRow
            servings={draft.servings}
            testID="planned-item-servings"
            onChange={setServings}
          />
        ) : null}
      </SheetBody>
    </Sheet>
  );
}
