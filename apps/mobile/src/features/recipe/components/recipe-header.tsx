import type { ReactNode } from "react";
import React from "react";
import { Text, View } from "react-native";
import { AnimatedNumber } from "@/components/animated-number";
import { SharedFromMark } from "@/components/household-mark";
import { Ionicons } from "@/components/icon";
import { useCategoryLabel } from "@/hooks/use-category-label";
import { useTokenColor } from "@/hooks/use-token-color";
import { plainText } from "@/lib/plain-text";
import { DISPLAY_TEXT_SCALE, PILL_TEXT_SCALE } from "@/lib/text-scale";
import { useThemeColor } from "heroui-native";
import { useIntl } from "react-intl";

import type { TimePart } from "@norish/shared-react/recipes";
import type { FullRecipeDTO } from "@norish/shared/contracts";
import {
  useActiveAllergies,
  useHiddenItemVisibility,
  useRights,
} from "@norish/shared-react/reader";
import {
  formatServings,
  recipeCardFacts,
  recipeTimes,
  usePageServings,
  useWorkedOutNutrition,
} from "@norish/shared-react/recipes";
import { formatMinutesHM, isAllergenTag, tagsBesideCategories } from "@norish/shared/lib/helpers";
import { countryFlagEmoji } from "@norish/shared/lib/recipe-provenance";

import { ClampedText } from "./clamped-text";
import { EndSplitBar } from "./split-bar";

/** One fact of the glance bar; `rolling` ones are figures that change under the reader. */
function Fact({
  icon,
  children,
  color,
  rolling = false,
}: {
  icon: string;
  children: string;
  color?: string;
  rolling?: boolean;
}) {
  const [muted] = useThemeColor(["muted"] as const);

  return (
    <View className="flex-1 flex-row items-center justify-center gap-[7px]">
      <Ionicons color={color ?? muted} name={icon as "time-outline"} size={18} />
      {rolling ? (
        <AnimatedNumber
          className="text-foreground text-base font-semibold"
          maxFontSizeMultiplier={PILL_TEXT_SCALE}
          value={children}
        />
      ) : (
        <Text
          className="text-foreground text-base font-semibold tabular-nums"
          maxFontSizeMultiplier={PILL_TEXT_SCALE}
        >
          {children}
        </Text>
      )}
    </View>
  );
}

const TIME_COLORS: Record<TimePart["kind"], string> = {
  prep: "bg-warning",
  cook: "bg-success",
  other: "bg-muted",
};

/** Prep, cook and Other Time as one split bar under the Glance Bar; a lone total draws none. */
function TimeBar({ parts }: { parts: TimePart[] }) {
  const intl = useIntl();
  const name = (kind: TimePart["kind"]) =>
    intl.formatMessage({ id: `recipes.cookingTime.${kind}` });

  if (parts.length === 0) return null;

  return (
    <View className="self-stretch px-1.5" testID="recipe-times">
      <EndSplitBar
        label={intl.formatList(
          parts.map(({ kind, minutes }) => `${name(kind)} ${formatMinutesHM(minutes)}`),
          { type: "conjunction" }
        )}
        segments={parts.map(({ kind, minutes }) => ({
          key: kind,
          weight: minutes,
          colorClassName: TIME_COLORS[kind],
          name: name(kind),
          value: formatMinutesHM(minutes) ?? "",
          atEnd: kind === "cook",
          testID: `recipe-times-${kind}`,
        }))}
      />
    </View>
  );
}

/** The title block: flag and name, the `rating` row, description, glance bar, time bar and tags. */
export function RecipeHeader({ recipe, rating }: { recipe: FullRecipeDTO; rating?: ReactNode }) {
  const categoryLabel = useCategoryLabel();
  const servings = usePageServings();
  const { allergies } = useActiveAllergies();
  const { showNutrition } = useHiddenItemVisibility();
  const { nutrition: workedOut } = useWorkedOutNutrition(recipe);
  const calories = useTokenColor("nutrition-calories");
  const facts = recipeCardFacts(recipe, allergies);
  const kcal = recipe.calories ?? workedOut?.perServing?.calories ?? null;
  const categories = recipe.categories.map(categoryLabel);
  const plainTags = facts.tagNames.filter((tag) => !isAllergenTag(tag, facts.allergySet));
  const allergens = facts.tagNames.filter((tag) => isAllergenTag(tag, facts.allergySet));
  const shown = [...categories, ...tagsBesideCategories(plainTags, recipe.categories)].join(", ");
  const { sharedFrom } = useRights().of(recipe);
  const flag = countryFlagEmoji(recipe.originCountry);
  const { totalMinutes, parts } = recipeTimes(recipe);
  const totalTime = totalMinutes != null ? formatMinutesHM(totalMinutes) : undefined;

  const glance = [
    totalTime ? { key: "time", node: <Fact icon="time-outline">{totalTime}</Fact> } : null,
    recipe.servings
      ? {
          key: "servings",
          node: (
            <Fact rolling icon="people-outline">
              {formatServings(servings)}
            </Fact>
          ),
        }
      : null,
    showNutrition && kcal != null
      ? {
          key: "calories",
          node: (
            <Fact rolling color={calories} icon="flame-outline">
              {String(Math.round(kcal))}
            </Fact>
          ),
        }
      : null,
  ].filter((fact) => fact !== null);

  return (
    <View className="items-center gap-3.5 px-5 pt-1">
      {sharedFrom ? <SharedFromMark inline household={sharedFrom} /> : null}
      <Text
        accessibilityLabel={recipe.name}
        accessibilityRole="header"
        className="text-foreground text-center text-[32px] leading-[38px] font-semibold tracking-[-0.7px]"
        maxFontSizeMultiplier={DISPLAY_TEXT_SCALE}
        testID="recipe-name"
      >
        {flag ? `${flag} ` : null}
        {recipe.name}
      </Text>
      {rating}
      {recipe.description ? (
        <ClampedText
          centred
          className="text-muted text-center text-base leading-[23px]"
          lines={4}
          text={plainText(recipe.description)}
        />
      ) : null}
      {glance.length > 0 ? (
        <View
          className="bg-surface mt-1 min-h-[52px] flex-row items-center self-stretch rounded-full"
          testID="recipe-glance"
        >
          {glance.map((fact, index) => (
            <React.Fragment key={fact.key}>
              {index > 0 ? <View className="bg-separator h-6 w-px" /> : null}
              {fact.node}
            </React.Fragment>
          ))}
        </View>
      ) : null}
      <TimeBar parts={parts} />
      {allergens.length > 0 || shown ? (
        <View
          className="flex-row flex-wrap items-center justify-center gap-1.5"
          testID="recipe-tags"
        >
          {allergens.map((tag) => (
            <View key={tag} className="bg-warning rounded-full px-2.5 py-0.5">
              <Text className="text-warning-foreground text-[13px] font-medium">{tag}</Text>
            </View>
          ))}
          {shown ? <Text className="text-muted text-center text-sm leading-5">{shown}</Text> : null}
        </View>
      ) : null}
    </View>
  );
}
