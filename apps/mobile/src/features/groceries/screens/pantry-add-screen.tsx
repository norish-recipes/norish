import type { SheetSearchInput } from "@/components/sheet-search-field";
import type { NativeStackNavigationProp } from "expo-router/native-stack";
import React, { useEffect, useEffectEvent, useRef, useState } from "react";
import { AccessibilityInfo, View } from "react-native";
import Animated from "react-native-reanimated";
import { IconButton } from "@/components/icon-button";
import { IngredientIconSlots } from "@/components/ingredient-icon";
import { SectionLabel } from "@/components/section-label";
import { Sheet, SheetScrollView } from "@/components/sheet";
import { SEARCH_SHEET_OPTIONS } from "@/components/sheet-options";
import { SheetSearchField } from "@/components/sheet-search-field";
import { useFocusOnMount } from "@/hooks/use-focus-on-mount";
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
import {
  talkTold,
  useGroceryPhotos,
  usePantryAddScreen,
  usePantryQuery,
} from "@norish/shared-react/groceries";
import { useIngredientIcons, usePantryOffers } from "@norish/shared-react/ingredients";
import { useConnectivity } from "@norish/shared-react/offline/react";
import { usePermissions } from "@norish/shared-react/reader";
import { PANTRY_INGREDIENT_NAME_MAX_LENGTH } from "@norish/shared/contracts/zod";
import { shownSuggestions } from "@norish/shared/lib/pantry";

import type { PhonePhoto } from "../utils/grocery-photo";
import type { PantryAddActions } from "../utils/pantry-add-requests";
import { FoodTile, FoodTiles } from "../components/food-tile";
import { ListeningView } from "../components/listening-view";
import { FoodRowsSkeleton, ShowMore } from "../components/pantry-rows";
import { PHOTO_WORDS, UnreadPhotoRow } from "../components/photo-stage";
import { ScanNeedsConnection } from "../components/scan-parts";
import { StockFields } from "../components/stock-fields";
import { ToAddList } from "../components/to-add-list";
import { useAfterKeyboard } from "../hooks/use-after-keyboard";
import { useListening } from "../hooks/use-listening";
import { useSpokenLanguage } from "../hooks/use-spoken-language";
import {
  pantryAddStart,
  pantryEntry,
  SHEET_GONE,
  usePantryAddSheet,
} from "../utils/pantry-add-requests";

/** A tile's test id: a kept food by its place, as the server may not have resolved it. */
const testIdOf = ({ kind, ingredientId }: PantryOffer, index: number) =>
  kind === "typed"
    ? "pantry-typed"
    : kind === "suggestion"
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
  const { isOffline } = useConnectivity();
  const blank = draft.trim() === "";
  const text = (id: string) => intl.formatMessage({ id: `groceries.pantry.${id}` });
  const spoken = useSpokenLanguage(intl.locale);
  const [speaking, setSpeaking] = useState(false);
  const canPhoto = usePermissions((permissions) => permissions.canReadPhotos);
  const photos = useGroceryPhotos<PhonePhoto>(list, intl.locale);
  /** After a Save that left nothing: a photo being read, failed or refused keeps the screen open. */
  const closeSaved = (close: () => void) => {
    if (!photos.unread || photos.unread.state === "empty") close();
  };
  // How the Save that waits for a reading closes its screen, where that is still in front.
  const closeRef = useRef(() => {});
  const listening = useListening(
    list,
    spoken,
    speaking,
    (count, failed) =>
      talkTold(
        (id, values) => intl.formatMessage({ id: `groceries.pantry.${id}` }, values),
        count,
        failed ? ["partUnread"] : []
      ),
    // Closes as Save would have; a food typed since keeps it open.
    () => blank && closeSaved(closeRef.current)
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
  const { offers, matches, loading } = usePantryOffers(field, items, words, {
    suggestions: shown,
    asTyped: true,
  });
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

  /** Adds what is ready, then `close`s; true where rows that can't be added yet stay. */
  const save = (close: () => void): boolean => {
    const { reading } = listening;

    // Nothing heard after Save reaches the list, but what is still being read does.
    if (reading) listening.stop();
    else listening.stopForGood();
    const saved = adding.add(matches);

    if (!saved) return false;
    successNotification();
    if (reading) {
      closeRef.current = close;
      listening.saved();
    } else if (!saved.left) closeSaved(close);

    return !reading && saved.left;
  };
  const add = () => {
    if (save(() => navigation.isFocused() && router.back())) fieldRef.current?.focus();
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
      save: (close) => void now()?.save(close),
      openRow: (row) => now()?.openStep(row) ?? false,
    };
  });
  const { rows, held, packs } = list;
  const { canAdd } = adding;

  useEffect(() => {
    latestRef.current = { adding, save, openStep };
  });
  useEffect(() => {
    usePantryAddSheet.setState({ rows, held, packs, canAdd, photos });
  }, [rows, held, packs, canAdd, photos]);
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
  const hearing = speaking && listening.hearing;

  useEffect(() => {
    if (hearing) return;
    for (const { name } of scanResults.slice(toldRef.current))
      AccessibilityInfo.announceForAccessibilityWithOptions(name ?? whichFood, { queue: true });
    toldRef.current = scanResults.length;
  }, [scanResults, whichFood, hearing]);

  // What became of the last photo, said as a scan's result is.
  const lastPhoto = photos.photos.at(-1);
  const toldPhotoRef = useRef<Record<string, string>>({});
  const photoTold =
    lastPhoto &&
    (lastPhoto.state === "read"
      ? intl.formatMessage({ id: "groceries.pantry.photoFound" }, { count: lastPhoto.finds.length })
      : text(PHOTO_WORDS[lastPhoto.state]));

  useEffect(() => {
    if (hearing || !lastPhoto || !photoTold) return;
    const told = toldPhotoRef.current;

    if (told[lastPhoto.id] === lastPhoto.state) return;
    told[lastPhoto.id] = lastPhoto.state;
    AccessibilityInfo.announceForAccessibilityWithOptions(photoTold, { queue: true });
  }, [hearing, lastPhoto, photoTold]);

  const openScanner = () => router.push(TAB_ROUTES.groceries.pantryScan);
  const { unread } = photos;
  const photoRow = unread && (
    <UnreadPhotoRow
      first={list.rows.length === 0}
      photo={unread}
      onOpen={() => {
        listening.abort();
        photos.show(unread.id);
        afterKeyboard(openScanner);
      }}
    />
  );
  // Above the offers on a blank field; under a typed food's fields, so a scan's Done is seen.
  const toAddList = (
    <ToAddList
      iconOf={adding.iconOf}
      packs={list.packs}
      rows={list.rows}
      onOpen={(row) => openStep(row)}
      onRemove={(row) => list.remove(row.key)}
    >
      {photoRow}
    </ToAddList>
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
      // As in the scanner, Close leaves listening for the field, keeping the list.
      onClose={speaking ? () => setSpeaking(false) : undefined}
    >
      <IngredientIconSlots rows={foodIds.map((foodId) => ({ foodId }))}>
        {speaking ? (
          <ListeningView
            listening={listening}
            noFoodsLine={text("noFoods")}
            rows={list.rows}
            spoken={spoken}
            toAdd={(unreadParts) => (
              <ToAddList
                markNew
                heading={false}
                iconOf={adding.iconOf}
                packs={0}
                rows={list.rows}
                onOpen={(row) => openStep(row)}
                onRemove={(row) => list.remove(row.key)}
              >
                {unreadParts || photoRow ? (
                  <>
                    {photoRow}
                    {unreadParts}
                  </>
                ) : null}
              </ToAddList>
            )}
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
                  icon={canPhoto ? "camera-outline" : "barcode-outline"}
                  label={text(canPhoto ? "scanOrPhoto" : "scan")}
                  testID="pantry-scan"
                  onPress={() => {
                    // A photo without finds is still to be seen; one that was read made way.
                    if (!unread) photos.toCamera();
                    afterKeyboard(openScanner);
                  }}
                />
                {spoken.locales ? (
                  <IconButton
                    field
                    icon="mic-outline"
                    label={text("speak")}
                    testID="pantry-mic"
                    onPress={() => afterKeyboard(() => setSpeaking(true))}
                  />
                ) : null}
              </View>
              {isOffline ? <ScanNeedsConnection photos={canPhoto} /> : null}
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
            </SheetScrollView>
          </>
        )}
      </IngredientIconSlots>
    </Sheet>
  );
}
