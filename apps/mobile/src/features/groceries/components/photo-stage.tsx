import React from "react";
import { ActivityIndicator, Image, Pressable, ScrollView, Text, View } from "react-native";
import { Ionicons } from "@/components/icon";
import { PillButton } from "@/components/pill-button";
import { SliceHairline } from "@/components/slice-row";
import { useTokenColor } from "@/hooks/use-token-color";
import { DISPLAY_TEXT_SCALE } from "@/lib/text-scale";
import { useIntl } from "react-intl";

import type { GroceryPhoto, ToAddRow } from "@norish/shared-react/groceries";
import { boxedFinds } from "@norish/shared-react/groceries";
import { foodDisplayName } from "@norish/shared/lib/ingredient-names";

import type { PhonePhoto } from "../utils/grocery-photo";
import type { Photos } from "../utils/pantry-add-requests";
import { leftEdge } from "../utils/left-edge";

/** The controls' row under the photo. */
const CONTROLS_HEIGHT = 64;
/** The share of the photo a lit find's name needs above its box, else it goes inside. */
const NAME_ROOM = 0.12;
/** Dark lines beside a box's own, so it shows on a white pack too. */
const BOX_SHADOW = "0 0 0 1px rgba(0,0,0,0.45), inset 0 0 0 1px rgba(0,0,0,0.25)";

/** What a photo says of itself until its finds are on the list: a key of its words. */
export const PHOTO_WORDS = {
  reading: "readingPhoto",
  empty: "photoEmpty",
  failed: "photoFailed",
  refused: "photoRefused",
} as const;

/** A photo as a small button that brings it back on screen. */
export function PhotoThumb({
  photo,
  label,
  shown = false,
  onPress,
}: {
  photo: GroceryPhoto<PhonePhoto>;
  label: string;
  shown?: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityLabel={label}
      accessibilityRole="button"
      accessibilityState={{ selected: shown }}
      // A gap inside the shown one's outline, which would be lost on a white photo.
      className={`size-11 rounded-xl border-white ${shown ? "border-2 p-[3px]" : "border"}`}
      testID="pantry-photo-thumb"
      onPress={onPress}
    >
      {photo.file ? (
        <Image
          className={`size-full ${shown ? "rounded-md" : "rounded-[11px]"}`}
          source={{ uri: photo.file.uri }}
        />
      ) : null}
    </Pressable>
  );
}

/** The things found, each boxed on the photo: the one lit is green and says its name. VoiceOver
 * reads them through their rows. */
function Finds({
  photo,
  rows,
  lit,
  onLight,
}: {
  photo: GroceryPhoto<PhonePhoto>;
  rows: readonly ToAddRow[];
  lit: string | null;
  onLight: (row: string) => void;
}) {
  const { locale } = useIntl();
  const left = leftEdge();
  const right = left === "left" ? "right" : "left";

  return boxedFinds(photo).map(({ row: key, box }) => {
    const row = rows.find((one) => one.key === key);

    if (row?.status !== "food") return null;
    const isLit = lit === key;
    const width = box.right - box.left;
    const height = box.bottom - box.top;
    // The name goes on the side of the photo with room for it.
    const side = (box.left + box.right) / 2 > 0.5 ? right : left;

    return (
      <Pressable
        key={key}
        className={`absolute rounded-lg border-2 ${isLit ? "border-success" : "border-white/90"}`}
        style={{
          [left]: `${box.left * 100}%`,
          top: `${box.top * 100}%`,
          width: `${width * 100}%`,
          height: `${height * 100}%`,
          boxShadow: BOX_SHADOW,
          // The smaller of two that overlap can be pressed; a lit one's name is over them all.
          zIndex: isLit ? 101 : Math.round((1 - width * height) * 100),
        }}
        testID="pantry-photo-find"
        onPress={() => onLight(key)}
      >
        {isLit ? (
          <View
            className={`absolute w-40 ${box.top > NAME_ROOM ? "bottom-full mb-1" : "top-1"} ${side === right ? "items-end" : "items-start"}`}
            pointerEvents="none"
            style={{ [side]: 0 }}
          >
            <Text
              className="bg-success text-success-foreground overflow-hidden rounded-full px-2 py-0.5 text-xs font-semibold"
              maxFontSizeMultiplier={DISPLAY_TEXT_SCALE}
              numberOfLines={1}
            >
              {foodDisplayName(row.food, locale)}
            </Text>
          </View>
        ) : null}
      </Pressable>
    );
  });
}

/** The photo in the camera's place, `width` by `height`: being read, its finds boxed over the list,
 * or why there are none. The whole photo always shows. */
export function PhotoStage({
  photos,
  rows,
  offline,
  width,
  height,
  onLight,
}: {
  photos: Photos;
  rows: readonly ToAddRow[];
  offline: boolean;
  width: number;
  height: number;
  /** Lights a find from its box, with its row in view. */
  onLight: (row: string) => void;
}) {
  const intl = useIntl();
  const { photos: all, shown, unread, lit, toCamera } = photos;
  const text = (id: string, values?: Record<string, number>) =>
    intl.formatMessage({ id: `groceries.pantry.${id}` }, values);

  if (!shown) return null;
  const { file, state } = shown;
  const numbered = (photo: GroceryPhoto<PhonePhoto>) =>
    text("photoNumber", { number: all.findIndex(({ id }) => id === photo.id) + 1 });
  const another = (
    <PillButton
      centred
      disabled={unread?.state === "reading"}
      icon="camera-outline"
      label={text("takeAnother")}
      testID="pantry-photo-another"
      onPress={toCamera}
    />
  );
  const room = height - CONTROLS_HEIGHT;
  const scale = file ? Math.min(width / file.width, room / file.height) : 0;
  const unusable = state !== "read" && state !== "reading";

  return (
    <View className="bg-black" style={{ width, height }} testID={`pantry-photo-${state}`}>
      <View className="items-center justify-center" style={{ height: room }}>
        {file ? (
          <View style={{ width: file.width * scale, height: file.height * scale }}>
            <Image
              accessible
              accessibilityLabel={numbered(shown)}
              accessibilityRole="image"
              className="size-full"
              source={{ uri: file.uri }}
            />
            <View
              accessibilityElementsHidden
              className="absolute inset-0"
              importantForAccessibility="no-hide-descendants"
            >
              <Finds lit={lit} photo={shown} rows={rows} onLight={onLight} />
            </View>
          </View>
        ) : null}
        {state === "reading" ? (
          <View className="absolute inset-0 items-center justify-center bg-black/40">
            <View className="flex-row items-center gap-2 rounded-full bg-black/60 px-3 py-1.5">
              <ActivityIndicator color="white" size="small" />
              <Text
                className="shrink text-sm font-medium text-white"
                maxFontSizeMultiplier={DISPLAY_TEXT_SCALE}
              >
                {text("readingPhoto")}
              </Text>
            </View>
          </View>
        ) : unusable ? (
          <View className="absolute inset-0 items-center justify-center gap-4 bg-black/70 px-8">
            <View className="gap-1">
              <Text
                className="text-center text-base font-semibold text-white"
                maxFontSizeMultiplier={DISPLAY_TEXT_SCALE}
              >
                {text(PHOTO_WORDS[state])}
              </Text>
              {state === "refused" ? (
                <Text
                  className="text-center text-sm text-white"
                  maxFontSizeMultiplier={DISPLAY_TEXT_SCALE}
                >
                  {text("photoRefusedHint")}
                </Text>
              ) : null}
            </View>
            <View className="flex-row flex-wrap justify-center gap-2.5">
              {state === "failed" && file ? (
                <PillButton
                  centred
                  disabled={offline}
                  label={intl.formatMessage({ id: "common.errorPage.retry" })}
                  testID="pantry-photo-retry"
                  onPress={() => photos.tryAgain(shown)}
                />
              ) : null}
              {state === "refused" ? (
                <PillButton
                  centred
                  label={text("backToScanning")}
                  testID="pantry-photo-back"
                  onPress={toCamera}
                />
              ) : (
                another
              )}
            </View>
          </View>
        ) : null}
      </View>
      <View
        className="flex-row items-center gap-3 px-4"
        style={{ height: CONTROLS_HEIGHT }}
        testID="pantry-photo-controls"
      >
        <ScrollView
          horizontal
          className="flex-1"
          contentContainerClassName="items-center gap-2"
          showsHorizontalScrollIndicator={false}
        >
          {all.length > 1
            ? all.map((photo) => (
                <PhotoThumb
                  key={photo.id}
                  label={numbered(photo)}
                  photo={photo}
                  shown={photo.id === shown.id}
                  onPress={() => photos.show(photo.id)}
                />
              ))
            : null}
        </ScrollView>
        {state === "reading" ? (
          <PillButton
            centred
            label={intl.formatMessage({ id: "common.actions.cancel" })}
            testID="pantry-photo-cancel"
            onPress={toCamera}
          />
        ) : state === "read" ? (
          another
        ) : null}
      </View>
    </View>
  );
}

/** A photo without finds as a "to add" list's last row, for a list seen away from the photo. */
export function UnreadPhotoRow({
  photo,
  first,
  onOpen,
}: {
  photo: GroceryPhoto<PhonePhoto>;
  first: boolean;
  onOpen: () => void;
}) {
  const intl = useIntl();
  const warning = useTokenColor("warning");

  if (photo.state === "read") return null;

  return (
    <View testID="pantry-unread-photo">
      <SliceHairline first={first} />
      <View className="min-h-14 flex-row items-center gap-3 px-3.5 py-2">
        <View className="bg-thumb size-9 items-center justify-center rounded-full">
          {photo.state === "reading" ? (
            <ActivityIndicator size="small" />
          ) : (
            <Ionicons color={warning} name="alert-circle-outline" size={22} />
          )}
        </View>
        <Text className="text-foreground min-w-0 flex-1 text-base">
          {intl.formatMessage({ id: `groceries.pantry.${PHOTO_WORDS[photo.state]}` })}
        </Text>
        <PillButton
          centred
          compact
          hitSlop={{ top: 5, bottom: 5 }}
          label={intl.formatMessage({ id: "groceries.pantry.showPhoto" })}
          testID="pantry-show-photo"
          onPress={onOpen}
        />
      </View>
    </View>
  );
}
