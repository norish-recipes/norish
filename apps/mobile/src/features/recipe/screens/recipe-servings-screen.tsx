import React from "react";
import { View } from "react-native";
import { SectionLabel } from "@/components/section-label";
import { useServingsStepper } from "@/components/servings-stepper";
import { Sheet, SheetBody } from "@/components/sheet";
import { Stepper } from "@/components/stepper";
import { ToggleChip } from "@/components/toggle-chip";
import { useRouter } from "expo-router";
import { useIntl } from "react-intl";

import {
  servingsDown,
  servingsUp,
  sharedMealServings,
  ShownPageRecipe,
  useLoadedPageRecipe,
  usePageServings,
  useRecipePageStore,
} from "@norish/shared-react/recipes";

import { RecipeSheetGate } from "../components/recipe-sheet-gate";
import { TypedServings } from "../components/typed-servings";
import { useSharedLink } from "../hooks/use-shared-link";

const MULTIPLIERS = [0.5, 1, 2, 3, 4];

/** The Servings body: step the servings or pick a scale; each change scales the page. */
function ServingsBody() {
  const intl = useIntl();
  const router = useRouter();
  const recipe = useLoadedPageRecipe();
  const servings = usePageServings();
  const setServings = useRecipePageStore((state) => state.setServings);
  const original = recipe.servings || 1;
  const stepper = useServingsStepper(servings);
  const picked = MULTIPLIERS.find((multiplier) => original * multiplier === servings);

  return (
    <SheetBody contentClassName="gap-3">
      <Stepper
        {...stepper}
        wide
        testID="recipe-servings-sheet"
        onDecrement={() => setServings(servingsDown(servings))}
        onIncrement={() => setServings(servingsUp(servings))}
      >
        <TypedServings servings={servings} onChange={setServings} />
      </Stepper>
      <SectionLabel>{intl.formatMessage({ id: "recipes.detail.multiplier" })}</SectionLabel>
      <View className="flex-row gap-2">
        {MULTIPLIERS.map((multiplier) => (
          <ToggleChip
            key={multiplier}
            even
            active={picked === multiplier}
            label={multiplier === 0.5 ? "½×" : `${multiplier}×`}
            testID={`recipe-multiplier-${multiplier}`}
            onPress={() => {
              setServings(original * multiplier);
              router.back();
            }}
          />
        ))}
      </View>
    </SheetBody>
  );
}

export function RecipeServingsScreen() {
  const intl = useIntl();

  return (
    <RecipeSheetGate
      name="recipe-servings"
      title={intl.formatMessage({ id: "recipes.form.servings" })}
    >
      <ServingsBody />
    </RecipeSheetGate>
  );
}

/** The Servings sheet of a Share Link's recipe, read under its link; empty until it is. */
export function SharedServingsScreen() {
  const intl = useIntl();
  const { view, link, key } = useSharedLink();

  return (
    <Sheet name="recipe-servings" title={intl.formatMessage({ id: "recipes.form.servings" })}>
      {view && view.kind !== "cookbook" ? (
        <ShownPageRecipe
          id={key}
          link={link}
          servings={sharedMealServings(view)}
          view={view.recipe}
        >
          <ServingsBody />
        </ShownPageRecipe>
      ) : null}
    </Sheet>
  );
}
