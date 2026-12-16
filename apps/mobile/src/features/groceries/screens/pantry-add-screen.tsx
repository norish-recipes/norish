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
import { SEARCH_SHEET_OPTIONS } from "@/components/sheet-options";
import { SheetSearchField } from "@/components/sheet-search-field";
import { Switch } from "@/components/switch";
import { useFocusOnMount } from "@/hooks/use-focus-on-mount";
import { useOnDeviceModel } from "@/hooks/use-on-device-model";
import { usePantryOfferWords } from "@/hooks/use-pantry-stock-text";
import { successNotification } from "@/lib/haptics";
import { SPRING_FADE_IN, SPRING_FADE_OUT } from "@/lib/motion/layout";
import { TAB_ROUTES } from "@/lib/tab-routes";
import { useNavigation, useRouter } from "expo-router";
import { useIntl } from "react-intl";

import type { PantryAddStep, ToAddFood, ToAddRow } from "@norish/shared-react/groceries";
import type { PantryOffer } from "@norish/shared-react/ingredients";
import type { PantryStock } from "@norish/shared/lib/pantry";
import { useSpellingRules } from "@norish/shared-react/config";
import { usePantryAddScreen, usePantryQuery } from "@norish/shared-react/groceries";
import { useIngredientIcons, usePantryOffers } from "@norish/shared-react/ingredients";
import { useConnectivity } from "@norish/shared-react/offline/react";
import { useDevicePreference } from "@norish/shared-react/reader";
import { PANTRY_INGREDIENT_NAME_MAX_LENGTH } from "@norish/shared/contracts/zod";
import { shownSuggestions } from "@norish/shared/lib/pantry";

import type { PantryAddActions } from "../utils/pantry-add-requests";
import { FoodTile, FoodTiles } from "../components/food-tile";
import { ListeningView } from "../components/listening-view";
import { FoodRowsSkeleton, ShowMore } from "../components/pantry-rows";
import { ScanNeedsConnection } from "../components/scan-parts";
import { StockFields } from "../components/stock-fields";
import { ToAddList } from "../components/to-add-list";
import { useAfterKeyboard } from "../hooks/use-after-keyboard";
import { useListening } from "../hooks/use-listening";
import { useSpeechLocales } from "../hooks/use-speech-locales";
import {
  pantryAddStart,
  pantryEntry,
  SHEET_GONE,
  usePantryAddSheet,
} from "../utils/pantry-add-requests";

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
  const [showAll, setShowAll] = useState(false);
  const [another, setAnother] = useState(false);
  const { isOffline } = useConnectivity();
  const blank = draft.trim() === "";
  const text = (id: string) => intl.formatMessage({ id: `groceries.pantry.${id}` });
  const addAnother = intl.formatMessage({ id: "groceries.panel.addAnother" });
  const [speech, noSpeech] = useSpeechLocales(intl.locale);
  const [speaking, setSpeaking] = useState(false);
  // The On-device Model is looked up once listening first opens and the preference is read, and
  // asked where it reads.
  const [modelOn, , modelRead] = useDevicePreference("pantryOnDeviceModel");
  const model = useOnDeviceModel(intl.locale, speaking && modelOn && modelRead);
  const listening = useListening(
    list,
    speech,
    intl.locale,
    speaking,
    (count) => intl.formatMessage({ id: "groceries.pantry.heardFoods" }, { count }),
    () => {
      noSpeech();
      setSpeaking(false);
    },
    // Unknown while the preference or the model's state is still read.
    modelOn && (!modelRead || model === null ? null : model === "ready")
  );

  // Listening opens the sheet to its full height, for the words and the rows under them.
  useEffect(() => {
    navigation.setOptions({
      sheetAllowedDetents: speaking ? [1] : SEARCH_SHEET_OPTIONS.sheetAllowedDetents,
    });
  }, [navigation, speaking]);
  // Any typing folds Show more back, so a cleared field offers the first six again.
  const change = (value: string) => {
    setDraft(value);
    setShowAll(false);
  };

  const { shown, more } = shownSuggestions(isRead ? adding.suggestions : [], showAll);
  const { offers, matches, loading } = usePantryOffers(field, items, words, shown);
  const offerIds = offers.map((offer) => offer.ingredientId);
  // The icons shown: the offers and the rows, of which only the offered and picked are asked for.
  const foodIds = [
    ...offerIds,
    ...list.rows.map((row) => (row.status === "food" ? adding.iconOf(row.food) : null)),
  ];

  useIngredientIcons(adding.askedIcons(offerIds));

  const stepRequest = (step: PantryAddStep, detail?: string) => ({
    step,
    detail,
    finish: (stock: PantryStock, chosen?: ToAddFood) => adding.finish(step, stock, chosen),
  });
  /** The entry step's route; false where another request still waits for its route. */
  const open = (request: Parameters<typeof pantryEntry.request>[0]) =>
    // Over the keyboard the second sheet would open lifted, and drop as the keyboard leaves.
    afterKeyboard(() => {
      if (!pantryEntry.request(request)) return false;
      router.push(TAB_ROUTES.groceries.pantryEntry);

      return true;
    }) !== false;
  /** A row's step or a tile food's, over whichever screen is in front: the talk ends first. */
  const openStep = (from: ToAddRow | ToAddFood, detail?: string) => {
    listening.abort();
    const opened = adding.openStep(from);

    return opened !== null && open("scan" in opened ? opened : stepRequest(opened.step, detail));
  };
  // UIKit presents one sheet at a time, so a food's step waits until this sheet is up.
  const openStart = useEffectEvent(() => {
    const step = adding.startStep();

    if (step) open(stepRequest(step, text("fromYourRecipes")));
  });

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
    // Nothing heard after Save reaches the list.
    listening.stopForGood();
    const closes = save();

    if (closes) router.back();
    else if (closes === false) fieldRef.current?.focus();
  };

  // The scanner and the entry step act through the sheet as of its last render, and read its rows;
  // once it has gone, its actions do nothing, also those kept from before.
  const latestRef = useRef<{
    adding: typeof adding;
    save: typeof save;
    openStep: typeof openStep;
  }>(null);
  const [actions] = useState((): PantryAddActions => {
    const now = () => latestRef.current;

    return {
      scanned: (texts, on) => now()?.adding.scanned(texts, on) ?? { held: null, counted: 0 },
      scanStep: (key) => now()?.adding.scanStep(key) ?? null,
      finish: (step, stock, chosen) => now()?.adding.finish(step, stock, chosen) ?? false,
      iconOf: (food) => now()?.adding.iconOf(food) ?? null,
      askedIcons: (offered, ...steps) => now()?.adding.askedIcons(offered, ...steps) ?? [],
      remove: (key) => now()?.adding.list.remove(key),
      drop: () => now()?.adding.list.drop(),
      setAnother: (on) => {
        if (now()) setAnother(on);
      },
      save: () => now()?.save() ?? null,
      openRow: (row) => now()?.openStep(row) ?? false,
    };
  });
  const { rows, held, packs } = list;
  const { canAdd } = adding;

  useEffect(() => {
    latestRef.current = { adding, save, openStep };
  });
  useEffect(() => {
    usePantryAddSheet.setState({ rows, held, packs, canAdd, another });
  }, [rows, held, packs, canAdd, another]);
  useEffect(() => {
    usePantryAddSheet.setState({ actions });

    return () => {
      latestRef.current = null;
      usePantryAddSheet.setState(SHEET_GONE);
    };
  }, [actions]);
  // Each scan's result is said once, over whichever screen is in front, queued after the last.
  const toldRef = useRef(0);
  const { scanResults } = adding;
  const whichFood = text("whichFood");

  // Held while listening: the recogniser would hear it.
  const hearing = speaking && listening.phase !== "stopped" && listening.phase !== "refused";

  useEffect(() => {
    if (hearing) return;
    for (const { name } of scanResults.slice(toldRef.current))
      AccessibilityInfo.announceForAccessibilityWithOptions(name ?? whichFood, { queue: true });
    toldRef.current = scanResults.length;
  }, [scanResults, whichFood, hearing]);

  // Above the offers on a blank field; under a typed food's fields, so a scan's Done is seen.
  const toAddList = (
    <ToAddList
      iconOf={adding.iconOf}
      packs={list.packs}
      rows={list.rows}
      onOpen={(row) => openStep(row)}
      onRemove={(row) => list.remove(row.key)}
    />
  );

  return (
    <Sheet
      confirm={{
        label: intl.formatMessage({ id: speaking ? "common.actions.save" : "common.actions.add" }),
        disabled: !adding.canAdd,
        onPress: add,
      }}
      name="pantry-add"
      title={text("add")}
    >
      <IngredientIconSlots rows={foodIds.map((foodId) => ({ foodId }))}>
        {speaking ? (
          <ListeningView
            listening={listening}
            modelLine={
              model === "off"
                ? text("modelOff")
                : model === "downloading"
                  ? text("modelDownloading")
                  : null
            }
            iconOf={adding.iconOf}
            rows={list.rows}
            onOpen={(row) => openStep(row)}
            onRemove={(row) => list.remove(row.key)}
            onType={() => setSpeaking(false)}
          />
        ) : (
          <>
            {/* Above the scroll view, not in it: UIKit scrolls a focused field's caret into view while
            the keyboard rises, and that offset stayed after it fell, cutting the field's top. */}
            <View className="gap-2 px-4 pt-1 pb-2">
              <View className="flex-row items-center gap-2">
                <View className="min-w-0 flex-1">
                  <SheetSearchField
                    fieldRef={fieldRef}
                    label={text("fieldLabel")}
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
                {speech ? (
                  <IconButton
                    field
                    icon="mic-outline"
                    label={text("speak")}
                    testID="pantry-mic"
                    onPress={() => afterKeyboard(() => setSpeaking(true))}
                  />
                ) : null}
              </View>
              {isOffline ? <ScanNeedsConnection /> : null}
            </View>
            <SheetScrollView nested contentClassName="gap-3" testID="pantry-add-list">
              {blank ? toAddList : null}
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
                          onOpen={() => openStep(food, stepDetail)}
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
              {blank ? null : (
                <>
                  <StockFields stock={field} onChange={field.setStock} />
                  {toAddList}
                </>
              )}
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
          </>
        )}
      </IngredientIconSlots>
    </Sheet>
  );
}
