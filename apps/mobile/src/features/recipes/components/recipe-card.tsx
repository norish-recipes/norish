import type { CardActions } from "@/hooks/use-card-actions";
import type { SearchHit } from "@/lib/recipe-results-props";
import type { ReactNode } from "react";
import React, { memo, useRef } from "react";
import { Text, View } from "react-native";
import { GestureDetector, useTapGesture } from "react-native-gesture-handler";
import { CardPhoto } from "@/components/card-photo";
import { HighlightedText } from "@/components/highlighted-text";
import { SharedFromMark } from "@/components/household-mark";
import { Ionicons } from "@/components/icon";
import { Pill } from "@/components/pill";
import { PressTap } from "@/components/press-tap";
import { useLargeText } from "@/hooks/use-large-text";
import { EXPIRY_TONE_CLASS, usePantryStockText } from "@/hooks/use-pantry-stock-text";
import { lightImpact } from "@/lib/haptics";
import { plainText } from "@/lib/plain-text";
import { recipeRoute } from "@/lib/tab-routes";
import { useIntl } from "react-intl";

import type { SharingHousehold } from "@norish/shared-react/reader";
import type { RecipeDashboardDTO } from "@norish/shared/contracts";
import type { RecipeViewMode } from "@norish/shared/contracts/zod/device-preferences";
import type { ExpiryText } from "@norish/shared/lib/pantry-stock-text";
import { usePlatform } from "@norish/shared-react/platform";
import { recipeCardFacts } from "@norish/shared-react/recipes";

import type { RecipeMenuAction } from "../utils/card-actions";
import type { SwipeAction, SwipeActionsHandle } from "./swipe-actions";
import { useCardActionMenu } from "../hooks/use-card-action-menu";
import {
  RECIPE_ACTION_DEFINITIONS,
  recipeMenuActions,
  recipeSwipeActions,
} from "../utils/card-actions";
import { CardMenu } from "./card-menu";
import { FavouriteMark } from "./favourite-mark";
import { MatchText } from "./match-text";
import { SwipeActions } from "./swipe-actions";
import { TAG_GAP, TagChips } from "./tag-chips";

type Props = {
  recipe: RecipeDashboardDTO;
  variant: RecipeViewMode;
  isFavorite: boolean;
  allergies: string[];
  actions: CardActions;
  /** While searching: why the recipe matched, shown in place of its description. */
  hit?: SearchHit;
};

/** A recipe in the Library as a row or grid card; its photo double-tap favourites, swipe and long
 * press offer what the rights allow, and it opens where the navigation says. Memoised: a page or refetch redraws the list's cells, and an unchanged card skips its gestures and menu. */
export const RecipeCard = memo(function RecipeCard({
  recipe,
  variant,
  isFavorite,
  allergies,
  actions,
  hit,
}: Props) {
  const intl = useIntl();
  const { navigation } = usePlatform();
  const facts = recipeCardFacts(recipe, allergies);
  // Why the Ingredients at home filter ranks it up; a search's match says why instead.
  const { expiring: expiringText, spoken } = usePantryStockText();
  const expiring =
    !hit && recipe.pantryExpiring
      ? expiringText(recipe.pantryExpiring, (parts) =>
          intl.formatMessage({ id: "recipes.card.expiringFood" }, parts)
        )
      : null;
  const Card = variant === "grid" ? GridCard : RowCard;
  const rights = actions.rights(recipe);
  const { canUse, sharedFrom } = rights;
  const swipeRef = useRef<SwipeActionsHandle>(null);
  const handlers: Record<RecipeMenuAction, () => void> = {
    favourite: () => actions.toggleFavourite(recipe),
    groceries: () => actions.addToGroceries(recipe),
    plan: () => actions.plan(recipe),
    addToCookbook: () => actions.addToCookbook(recipe),
    removeFromCookbook: () => actions.removeFromCookbook(recipe),
    delete: () => actions.deleteRecipe(recipe, undefined, swipeRef.current ?? undefined),
  };
  const definition = (key: RecipeMenuAction) =>
    RECIPE_ACTION_DEFINITIONS[key === "favourite" && isFavorite ? "unfavourite" : key];
  const { items, accessibilityProps } = useCardActionMenu(
    recipeMenuActions({ ...rights, canRemoveFromCookbook: actions.canRemoveFromCookbook }),
    definition,
    handlers
  );
  const swipe: SwipeAction[] = recipeSwipeActions(rights).map((key) => {
    const { labelId, swipeLabelId } = definition(key);

    return {
      key,
      label: intl.formatMessage({ id: swipeLabelId ?? labelId }),
      onPress: handlers[key],
      testID: `recipe-swipe-${key}-${recipe.id}`,
    };
  });
  const open = () => navigation.toRecipe(recipe.id);
  // The single tap waits on the double tap, which only the photo owns.
  const doubleTap = useTapGesture({
    numberOfTaps: 2,
    maxDelay: 250,
    runOnJS: true,
    enabled: canUse,
    onActivate: () => {
      lightImpact();
      handlers.favourite();
    },
  });

  return (
    <SwipeActions ref={swipeRef} actions={swipe} itemKey={recipe.id} variant={variant}>
      <View
        accessible
        {...accessibilityProps}
        accessibilityLabel={spoken(
          recipe.name,
          isFavorite ? intl.formatMessage({ id: "recipes.dashboard.favourited" }) : "",
          expiring?.text ?? ""
        )}
        accessibilityRole="button"
        className={variant === "grid" ? "flex-1" : undefined}
        testID={`recipe-card-${recipe.id}`}
        onAccessibilityTap={open}
      >
        <CardMenu href={recipeRoute(recipe.id)} items={items}>
          <PressTap
            className={variant === "grid" ? "flex-1" : undefined}
            requireToFail={doubleTap}
            onPress={open}
          >
            <Card
              expiring={expiring}
              facts={facts}
              isFavorite={isFavorite}
              sharedFrom={sharedFrom}
              hit={hit}
              photoGesture={doubleTap}
              recipe={recipe}
            />
          </PressTap>
        </CardMenu>
      </View>
    </SwipeActions>
  );
});

type CardProps = {
  recipe: RecipeDashboardDTO;
  facts: ReturnType<typeof recipeCardFacts>;
  isFavorite: boolean;
  /** The double tap the photo owns. */
  photoGesture: ReturnType<typeof useTapGesture>;
  /** The household a shared recipe comes from, marked where the heart would be. */
  sharedFrom: SharingHousehold | null;
  hit?: SearchHit;
  /** The food that expires soon, in place of the description. */
  expiring: ExpiryText | null;
};

/** The clock and the reason, in the colour of its date. */
function ExpiringFood({
  expiring,
  className,
  lines,
}: {
  expiring: NonNullable<CardProps["expiring"]>;
  className: string;
  lines: number;
}) {
  return (
    <Text
      className={`${className} ${EXPIRY_TONE_CLASS[expiring.tone]}`}
      numberOfLines={lines}
      testID="expiring-food"
    >
      <Ionicons name="time-outline" size={13} /> {expiring.text}
    </Text>
  );
}

/** The recipe's title and the line under it: the match while searching, else the description. */
function titleAndLine({ recipe, facts, hit }: CardProps) {
  if (!hit) return { title: recipe.name, line: plainText(facts.description) };

  return {
    title:
      hit.match.field === "title" ? (
        <HighlightedText search={hit.search} text={recipe.name} />
      ) : (
        recipe.name
      ),
    line: <MatchText match={hit.match} search={hit.search} />,
  };
}

function DoubleTapPhoto({
  gesture,
  className,
  children,
}: {
  gesture: CardProps["photoGesture"];
  className: string;
  children: ReactNode;
}) {
  return (
    <GestureDetector gesture={gesture}>
      <View className={className}>{children}</View>
    </GestureDetector>
  );
}

/** The photo's corner: the sharing household's name, else the heart of a favourite. */
function PhotoMark({
  isFavorite,
  sharedFrom,
  size,
}: Pick<CardProps, "isFavorite" | "sharedFrom"> & { size: number }) {
  if (sharedFrom) return <SharedFromMark household={sharedFrom} />;

  return isFavorite ? <FavouriteMark size={size} /> : null;
}

function RowCard(props: CardProps) {
  const { recipe, facts, isFavorite, photoGesture, sharedFrom, expiring } = props;
  const { tagNames, allergySet, timeLabel, servings } = facts;
  const { title, line } = titleAndLine(props);
  // At accessibility text sizes the card grows, or the title alone would fill it.
  const large = useLargeText();

  return (
    <View
      className={`bg-surface flex-row overflow-hidden rounded-[20px] ${large ? "min-h-[116px]" : "h-[116px]"}`}
    >
      <DoubleTapPhoto className="w-[108px]" gesture={photoGesture}>
        <CardPhoto className="absolute inset-0" image={recipe.image} />
        <PhotoMark isFavorite={isFavorite} sharedFrom={sharedFrom} size={28} />
      </DoubleTapPhoto>
      <View className="min-w-0 flex-1 gap-[3px] px-3.5 py-3">
        <Text
          className="text-foreground text-base font-semibold"
          ellipsizeMode="tail"
          numberOfLines={1}
        >
          {title}
        </Text>
        {expiring ? (
          <ExpiringFood className="text-sm" expiring={expiring} lines={large ? 4 : 2} />
        ) : (
          <Text className="text-muted text-sm" ellipsizeMode="tail" numberOfLines={1}>
            {line}
          </Text>
        )}
        <View className="mt-auto flex-row overflow-hidden" style={{ gap: TAG_GAP }}>
          {timeLabel ? (
            <Pill icon="time-outline" size="row">
              {timeLabel}
            </Pill>
          ) : null}
          {servings ? (
            <Pill icon="people-outline" size="row">
              {servings}
            </Pill>
          ) : null}
          <TagChips
            allergySet={allergySet}
            look="plain"
            tags={tagNames}
            testID={`recipe-card-tags-${recipe.id}`}
          />
        </View>
      </View>
    </View>
  );
}

function GridCard(props: CardProps) {
  const { recipe, facts, isFavorite, photoGesture, sharedFrom, expiring } = props;
  const { tagNames, allergySet, timeLabel, servings } = facts;
  const { title, line } = titleAndLine(props);

  return (
    <View className="bg-surface border-border h-[286px] overflow-hidden rounded-3xl border">
      {/* A long reason it ranks up takes its room from the photo, never from the footer. */}
      <DoubleTapPhoto className="min-h-0 flex-1" gesture={photoGesture}>
        <CardPhoto className="absolute inset-0" image={recipe.image} />
        <PhotoMark isFavorite={isFavorite} sharedFrom={sharedFrom} size={32} />
        <TagChips
          allergySet={allergySet}
          look="photo"
          tags={tagNames}
          testID={`recipe-card-tags-${recipe.id}`}
        />
      </DoubleTapPhoto>
      <View className="min-h-[124px] shrink px-3 pt-2.5 pb-3">
        <Text
          className="text-foreground shrink-0 text-sm leading-[19px] font-semibold"
          numberOfLines={2}
        >
          {title}
        </Text>
        {expiring ? (
          <ExpiringFood className="mt-0.5 mb-2 shrink text-xs" expiring={expiring} lines={4} />
        ) : (
          <Text className="text-muted mt-0.5 text-xs" numberOfLines={1}>
            {line}
          </Text>
        )}
        <View className="border-border mt-auto shrink-0 flex-row gap-1 overflow-hidden border-t pt-2.5">
          {timeLabel ? (
            <Pill icon="time-outline" size="footer">
              {timeLabel}
            </Pill>
          ) : null}
          {servings ? (
            <Pill icon="people-outline" size="footer">
              {servings}
            </Pill>
          ) : null}
        </View>
      </View>
    </View>
  );
}
