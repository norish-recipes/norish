import type { SheetSearchInput } from "@/components/sheet-search-field";
import type { NativeStackNavigationProp } from "expo-router/native-stack";
import React, { useEffect, useEffectEvent, useRef, useState } from "react";
import { AccessibilityInfo, View } from "react-native";
import Animated from "react-native-reanimated";
import { Card, CardRow } from "@/components/card";
import { IconButton } from "@/components/icon-button";
import { IngredientIconSlots } from "@/components/ingredient-icon";
import { SectionLabel } from "@/components/section-label";
import { Sheet, SheetScrollView } from "@/components/sheet";
import { SheetSearchField } from "@/components/sheet-search-field";
import { Switch } from "@/components/switch";
import { useFocusOnMount } from "@/hooks/use-focus-on-mount";
import { usePantryOfferWords } from "@/hooks/use-pantry-stock-text";
import { successNotification } from "@/lib/haptics";
import { SPRING_FADE_IN, SPRING_FADE_OUT } from "@/lib/motion/layout";
import { TAB_ROUTES } from "@/lib/tab-routes";
import { useNavigation, useRouter } from "expo-router";
import { useIntl } from "react-intl";

import type { PantryAddStep, ToAddRow } from "@norish/shared-react/groceries";
import type { PantryOffer } from "@norish/shared-react/ingredients";
import type { PantryStock } from "@norish/shared/lib/pantry";
import { useSpellingRules } from "@norish/shared-react/config";
import {
  usePantryAddScreen,
  usePantryQuery,
  usePantrySuggestions,
} from "@norish/shared-react/groceries";
import { useIngredientIcons, usePantryOffers } from "@norish/shared-react/ingredients";
import { useConnectivity } from "@norish/shared-react/offline/react";
import { PANTRY_INGREDIENT_NAME_MAX_LENGTH } from "@norish/shared/contracts/zod";
import { shownSuggestions } from "@norish/shared/lib/pantry";

import { FoodTile, FoodTiles } from "../components/food-tile";
import { FoodRowsSkeleton, ShowMore } from "../components/pantry-rows";
import { ScanNeedsConnection } from "../components/scan-parts";
import { StockFields } from "../components/stock-fields";
import { ToAddList } from "../components/to-add-list";
import { useAfterKeyboard } from "../hooks/use-after-keyboard";
import { pantryAddSheet, pantryAddStart, pantryEntry } from "../utils/pantry-add-requests";

/** A tile's test id: a kept food by its place, as the server may not have resolved it. */
const testIdOf = ({ kind, ingredientId }: PantryOffer, index: number) =>
  kind === "suggestion"
    ? `pantry-suggested-${ingredientId}`
    : kind === "kept"
      ? `pantry-known-${index}`
      : `pantry-match-${ingredientId}`;

/** Add to pantry: one text field over the "to add" list and the foods on offer. Nothing reaches the
 * Pantry until Add, which also adds a typed text as typed, resolved by the server. */
export function PantryAddScreen() {
  const intl = useIntl();
  const router = useRouter();
  const navigation = useNavigation<NativeStackNavigationProp<Record<string, undefined>>>();
  const afterKeyboard = useAfterKeyboard();
  const rules = useSpellingRules();
  const words = usePantryOfferWords();
  const { items, isRead } = usePantryQuery();
  const [asked] = useState(pantryAddStart.take);
  const adding = usePantryAddScreen(items, intl.locale, rules, asked);
  const { start } = adding;
  const { field, list } = adding;
  const { draft, setDraft } = field;
  const fieldRef = useFocusOnMount<SheetSearchInput>(!start);
  const { suggestions: offered } = usePantrySuggestions(items);
  const [showAll, setShowAll] = useState(false);
  const [another, setAnother] = useState(false);
  const [heldScan, setHeldScan] = useState<string | null>(null);
  const { isOffline } = useConnectivity();
  const blank = draft.trim() === "";
  const text = (id: string) => intl.formatMessage({ id: `groceries.pantry.${id}` });
  const addAnother = intl.formatMessage({ id: "groceries.panel.addAnother" });
  // Any typing folds Show more back, so a cleared field offers the first six again.
  const change = (value: string) => {
    setDraft(value);
    setShowAll(false);
  };

  const { shown, more } = shownSuggestions(isRead ? offered : [], showAll);
  const { offers, matches, loading } = usePantryOffers(field, items, words, shown);
  const foodIds = [
    ...offers.map((offer) => offer.ingredientId),
    ...list.rows.map((row) =>
      row.status !== "food" || typeof row.food === "string" ? null : row.food.ingredientId
    ),
  ];

  useIngredientIcons(foodIds.filter((id): id is string => Boolean(id)));

  const open = (step: PantryAddStep, detail?: string) =>
    // Over the keyboard the second sheet would open lifted, and drop as the keyboard leaves.
    afterKeyboard(() => {
      const finish = (stock: PantryStock) => adding.finish(step, stock);

      if (pantryEntry.request({ step, detail, finish }))
        router.push(TAB_ROUTES.groceries.pantryEntry);
    });
  // UIKit presents one sheet at a time, so a food's step waits until this sheet is up.
  const openStart = useEffectEvent(() => {
    const step = adding.startStep();

    if (step) open(step, text("fromYourRecipes"));
  });

  useEffect(() => pantryEntry.drop, []);
  // A held scan's step opens once the scanner has gone: UIKit presents one sheet at a time.
  useEffect(() => {
    if (!heldScan) return;
    const stop = navigation.addListener("transitionEnd", () => {
      stop();
      setHeldScan(null);
      if (pantryEntry.request({ scan: heldScan })) router.push(TAB_ROUTES.groceries.pantryEntry);
    });

    return stop;
  }, [navigation, router, heldScan]);
  useEffect(() => {
    if (!start?.step) return;
    const stop = navigation.addListener("transitionEnd", () => {
      stop();
      openStart();
    });

    return stop;
  }, [navigation, start]);

  /** True where the sheet closes now, false where it stays open for more. */
  const save = () => {
    const saved = adding.add(matches);

    if (!saved) return null;
    successNotification();

    return !another && !saved.left;
  };
  const add = () => {
    const closes = save();

    if (closes) router.back();
    else if (closes === false) fieldRef.current?.focus();
  };
  const openRow = (row: ToAddRow) => {
    if (row.code === null && row.status === "food") open(adding.rowStep(row));
    else if (pantryEntry.request({ scan: row.key })) router.push(TAB_ROUTES.groceries.pantryEntry);
  };

  const sheet = { adding, another, save, openRow, openScan: setHeldScan };

  // The scanner and the entry step read the list here, as of the last render, until the sheet goes.
  useEffect(() => pantryAddSheet.set({ ...sheet, setAnother: (on) => setAnother(on) }));
  useEffect(() => () => pantryAddSheet.set(null), []);
  // Each scan's result is said once, over whichever screen is in front.
  const toldRef = useRef(0);
  const { scanResults } = adding;
  const whichFood = text("whichFood");

  useEffect(() => {
    for (const { name } of scanResults.slice(toldRef.current))
      AccessibilityInfo.announceForAccessibility(name ?? whichFood);
    toldRef.current = scanResults.length;
  }, [scanResults, whichFood]);

  return (
    <Sheet
      confirm={{
        label: intl.formatMessage({ id: "common.actions.add" }),
        disabled: !adding.canAdd,
        onPress: add,
      }}
      name="pantry-add"
      title={text("add")}
    >
      <IngredientIconSlots rows={foodIds.map((foodId) => ({ foodId }))}>
        {/* Above the scroll view, not in it: UIKit scrolls a focused field's caret into view while
            the keyboard rises, and that offset stayed after it fell, cutting the field's top. */}
        <View className="gap-2 px-4 pt-1 pb-2">
          <View className="flex-row items-center gap-2">
            <View className="min-w-0 flex-1">
              <SheetSearchField
                fieldRef={fieldRef}
                label={text("fieldPlaceholder")}
                maxLength={PANTRY_INGREDIENT_NAME_MAX_LENGTH}
                testID="pantry-add-field"
                value={draft}
                // Taking nothing until the Pantry is read: a food added then could double one kept.
                onChange={isRead ? change : undefined}
                onSubmit={add}
              />
            </View>
            <IconButton
              field
              disabled={isOffline}
              icon="barcode-outline"
              label={text("scan")}
              testID="pantry-scan"
              onPress={() => afterKeyboard(() => router.push(TAB_ROUTES.groceries.pantryScan))}
            />
          </View>
          {isOffline ? <ScanNeedsConnection /> : null}
        </View>
        <SheetScrollView nested contentClassName="gap-3" testID="pantry-add-list">
          {blank ? (
            <ToAddList
              packs={list.packs}
              rows={list.rows}
              onOpen={openRow}
              onRemove={(row) => list.remove(row.key)}
            />
          ) : null}
          {blank && offers.length > 0 ? (
            <SectionLabel className="uppercase">{text("fromYourRecipes")}</SectionLabel>
          ) : null}
          {offers.length > 0 ? (
            <Animated.View entering={blank ? undefined : SPRING_FADE_IN}>
              <FoodTiles
                foods={offers}
                render={(offer) => {
                  const { key, food, stepDetail, ingredientId, name, detail } = offer;

                  return (
                    <FoodTile
                      key={key}
                      added={list.rowOf(food) !== undefined}
                      detail={detail}
                      ingredientId={ingredientId}
                      name={name}
                      testID={testIdOf(offer, offers.indexOf(offer))}
                      onOpen={() => open(adding.stepFor(food), stepDetail)}
                      onToggle={() => adding.toggle(food)}
                    />
                  );
                }}
              />
            </Animated.View>
          ) : loading && !blank ? (
            // Fades out over the matches fading in, one crossfade.
            <Animated.View exiting={SPRING_FADE_OUT}>
              <FoodRowsSkeleton rows={2} testID="pantry-add-searching" />
            </Animated.View>
          ) : null}
          {blank && more ? <ShowMore onPress={() => setShowAll(true)} /> : null}
          {blank ? null : <StockFields stock={field} onChange={field.setStock} />}
          <Card>
            <CardRow first label={addAnother}>
              <Switch
                accessibilityLabel={addAnother}
                isSelected={another}
                testID="pantry-add-another"
                onSelectedChange={setAnother}
              />
            </CardRow>
          </Card>
        </SheetScrollView>
      </IngredientIconSlots>
    </Sheet>
  );
}
