import React, { useDeferredValue, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { CardPhoto } from "@/components/card-photo";
import { CompletionBar } from "@/components/completion-bar";
import { formatDay } from "@/components/day-card";
import { EmptyCard } from "@/components/empty-card";
import { Ionicons } from "@/components/icon";
import { IconButton } from "@/components/icon-button";
import { Loader } from "@/components/loader";
import { PlanPicker } from "@/components/plan-block";
import { ServingsPopover } from "@/components/servings-popover";
import { Sheet, SheetList } from "@/components/sheet";
import { SheetSearchField } from "@/components/sheet-search-field";
import { SliceHairline, sliceRowClass } from "@/components/slice-row";
import { asSlot } from "@/lib/slot-segments";
import { stripDays } from "@/lib/strip-days";
import { useLocalSearchParams } from "expo-router";
import { Button, Skeleton, useThemeColor } from "heroui-native";
import { useIntl } from "react-intl";

import { useSlotPlanning } from "@norish/shared-react/calendar";
import { servingsToPlan } from "@norish/shared-react/calendar/todays-meals";
import { useToday } from "@norish/shared-react/reader";
import {
  useRandomRecipe,
  useRecipeListSubscription,
  useRecipesQuery,
} from "@norish/shared-react/recipes";
import { completionsFor } from "@norish/shared/lib/completions";
import { parseDateKey } from "@norish/shared/lib/helpers";

import { usePlanExit } from "../hooks/use-plan-exit";
import { usePlannedToast } from "../hooks/use-planned-toast";

const SKELETON_ROWS = [0, 1, 2, 3];
// How many of the top results' titles are offered as Completions.
const TOP_RESULTS = 5;

/** Plan a recipe: a day (strip or date chip), a slot, then a recipe from the search, a random one
 * or a note. Opened on one day (`date`) it is that day's add, without the strip. */
export function PlanRecipeScreen() {
  const intl = useIntl();
  const params = useLocalSearchParams<{ slot?: string; date?: string }>();
  const today = useToday();
  const day = params.date ?? null;
  const days = stripDays(today);
  const [picked, setPicked] = useState<{ day: string; fromStrip: boolean } | null>(null);
  // Today until a day is picked; a strip day that midnight took off the strip is today again.
  const stripped = picked?.fromStrip && !days.includes(picked.day);
  const date = day ?? (picked && !stripped ? picked.day : today);
  const [slot, setSlot] = useState(() => asSlot(params.slot));
  const [input, setInput] = useState("");
  const [focused, setFocused] = useState(false);
  const search = useDeferredValue(input.trim());
  const { recipes, isLoading, isPlaceholderData, error, loadMore } = useRecipesQuery({
    search: search || undefined,
  });
  const { getRandomRecipe } = useRandomRecipe();
  const exit = usePlanExit();
  const plannedToast = usePlannedToast();
  // The servings changed on a row, by recipe id.
  const [servings, setServings] = useState<Record<string, number>>({});
  const { isRandomLoading, planRecipe, planRandom, planNote } = useSlotPlanning({
    date: parseDateKey(date),
    slot,
    getRandomRecipe,
    close: exit,
    onRandomPlanned: plannedToast,
  });

  useRecipeListSubscription();

  const completions = completionsFor(
    input,
    recipes.slice(0, TOP_RESULTS).map((recipe) => recipe.name)
  );

  const hasNote = input.trim().length > 0;
  // A household with no recipes has nothing to pick at random, so the sheet says so instead.
  const noRecipes =
    !input.trim() && !search && !isLoading && !isPlaceholderData && !error && recipes.length === 0;
  const first = error && recipes.length === 0 ? "rounded-[22px]" : "rounded-t-[22px]";

  const header = (
    <View className="gap-3">
      <PlanPicker
        date={date}
        days={!day}
        slot={slot}
        testID="plan-recipe"
        onDateChange={(next, fromStrip) => setPicked({ day: next, fromStrip })}
        onSlotChange={setSlot}
      />

      <SheetSearchField
        completes
        label={intl.formatMessage({ id: "calendar.panel.searchOrAddNote" })}
        testID="plan-recipe-search"
        value={input}
        onBlur={() => setFocused(false)}
        onChange={setInput}
        onFocus={() => setFocused(true)}
      />

      {noRecipes ? (
        <EmptyCard
          icon="book-outline"
          placement="sheet"
          testID="plan-recipe-empty"
          title={intl.formatMessage({ id: "recipes.empty.title" })}
        />
      ) : (
        <View className={`bg-sand ${first}`}>
          {hasNote ? (
            <ActionRow
              icon="document-text-outline"
              label={intl.formatMessage({ id: "calendar.panel.addNote" }, { input: input.trim() })}
              testID="plan-recipe-note"
              onPress={() => planNote(input)}
            />
          ) : (
            <ActionRow
              busy={isRandomLoading}
              icon="dice-outline"
              label={intl.formatMessage({ id: "calendar.panel.random" })}
              testID="plan-recipe-random"
              onPress={() => void planRandom()}
            />
          )}
          {error ? (
            <Text className="text-danger border-line border-t p-4 text-base">
              {intl.formatMessage({ id: "calendar.panel.failedToLoadRecipes" })}
            </Text>
          ) : null}
        </View>
      )}
    </View>
  );

  return (
    <Sheet
      name="plan-recipe"
      title={
        day
          ? intl.formatMessage(
              { id: "calendar.panel.addToDay" },
              { day: formatDay(intl, parseDateKey(day)) }
            )
          : intl.formatMessage({ id: "calendar.mobile.planRecipe" })
      }
    >
      <SheetList
        ListEmptyComponent={
          error || noRecipes ? undefined : (
            <View className="bg-sand border-line rounded-b-[22px] border-t">
              {isLoading ? (
                SKELETON_ROWS.map((row) => (
                  <View key={row} className="flex-row items-center gap-3 px-3.5 py-2.5">
                    <Skeleton className="size-10 rounded-xl" />
                    <Skeleton className="h-4 w-40 rounded-md" />
                  </View>
                ))
              ) : (
                <Text className="text-muted p-4 text-base">
                  {intl.formatMessage({ id: "calendar.panel.noRecipesFound" })}
                </Text>
              )}
            </View>
          )
        }
        ListHeaderComponent={header}
        data={recipes}
        keyExtractor={(recipe) => recipe.id}
        renderItem={({ item: recipe, index }) => {
          const planned = servingsToPlan(servings[recipe.id], recipe.servings);
          const plan = () => planRecipe(recipe, slot, planned);

          return (
            // Not one element for a screen reader: the recipe, its servings and its + are each reached.
            <Pressable
              accessible={false}
              className={sliceRowClass({ first: false, last: index === recipes.length - 1 }, true)}
              onPress={plan}
            >
              <SliceHairline tall first={false} />
              <View
                accessible
                accessibilityLabel={intl.formatMessage(
                  { id: "calendar.panel.planOnDay" },
                  { name: recipe.name, day: formatDay(intl, parseDateKey(date)) }
                )}
                accessibilityRole="button"
                className="flex-1 flex-row items-center gap-3"
                testID={`plan-recipe-${recipe.id}`}
                onAccessibilityTap={plan}
              >
                <CardPhoto className="size-10 rounded-xl" image={recipe.image} />
                <Text className="text-foreground flex-1 text-base" numberOfLines={1}>
                  {recipe.name}
                </Text>
              </View>
              <ServingsPopover
                servings={planned ?? 1}
                testID={`plan-recipe-servings-${recipe.id}`}
                onChange={(next) => setServings((current) => ({ ...current, [recipe.id]: next }))}
              />
              <IconButton
                icon="add"
                label={intl.formatMessage({ id: "groceries.usuals.add" }, { name: recipe.name })}
                onPress={plan}
              />
            </Pressable>
          );
        }}
        onEndReached={loadMore}
        onEndReachedThreshold={0.6}
      />
      <CompletionBar completions={completions.offered} focused={focused} onFill={setInput} />
    </Sheet>
  );
}

function ActionRow({
  icon,
  label,
  busy,
  testID,
  onPress,
}: {
  icon: React.ComponentProps<typeof Ionicons>["name"];
  label: string;
  busy?: boolean;
  testID: string;
  onPress: () => void;
}) {
  const [accent] = useThemeColor(["accent"] as const);

  return (
    <Button
      className="h-auto justify-start gap-3 rounded-none px-3.5 py-2.5"
      isDisabled={busy}
      testID={testID}
      variant="ghost"
      onPress={onPress}
    >
      <View className="bg-sand size-11 items-center justify-center rounded-xl">
        {busy ? <Loader /> : <Ionicons color={accent} name={icon} size={20} />}
      </View>
      <Text className="text-foreground flex-1 text-base font-medium" numberOfLines={1}>
        {label}
      </Text>
    </Button>
  );
}
