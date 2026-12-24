import type { ComponentProps, ReactNode, Ref } from "react";
import type { ViewInstance } from "react-native";
import React, { useEffect } from "react";
import { ActivityIndicator, StyleSheet, Text, View } from "react-native";
import Animated, { useAnimatedStyle, useSharedValue } from "react-native-reanimated";
import { Card } from "@/components/card";
import { Ionicons } from "@/components/icon";
import { IngredientIcon } from "@/components/ingredient-icon";
import { NativeMenu } from "@/components/native-menu";
import { PillButton } from "@/components/pill-button";
import { SectionLabel } from "@/components/section-label";
import { SliceHairline } from "@/components/slice-row";
import { useAccentTextColor } from "@/hooks/use-accent-text-color";
import { useFreshRows } from "@/hooks/use-fresh-rows";
import { useLargeText } from "@/hooks/use-large-text";
import { usePantryStockText } from "@/hooks/use-pantry-stock-text";
import { useTokenColor } from "@/hooks/use-token-color";
import { timedTo } from "@/lib/motion/timed";
import { useIntl } from "react-intl";

import type { ToAddFood, ToAddRow } from "@norish/shared-react/groceries";
import { boxedFinds, scannedCode } from "@norish/shared-react/groceries";

import type { Photos } from "../utils/pantry-add-requests";

function DateChip({ date, text }: { date: string | null; text: string }) {
  const muted = useTokenColor("muted");
  const accentText = useAccentTextColor();

  return (
    <View className="bg-default min-h-8 flex-row items-center gap-1.5 self-center rounded-full px-3 py-1">
      {date ? null : <Ionicons color={muted} name="calendar-outline" size={14} />}
      <Text
        className={date ? "text-sm font-medium" : "text-muted text-sm"}
        style={date ? { color: accentText } : undefined}
      >
        {text}
      </Text>
    </View>
  );
}

/** A scanned code still looked up, or asking for its food: a mark in the icon's place, its words
 * and the code, and Choose where it asks. */
function CodeRow({ row, onOpen }: { row: ToAddRow; onOpen: () => void }) {
  const intl = useIntl();
  const warning = useTokenColor("warning");
  const { asking, words, code } = scannedCode(row);

  return (
    <>
      <View className="bg-thumb size-9 items-center justify-center rounded-full">
        {asking ? (
          <Ionicons color={warning} name="help-circle-outline" size={22} />
        ) : (
          <ActivityIndicator size="small" />
        )}
      </View>
      <View className="min-w-0 flex-1">
        <Text className={asking ? "text-foreground text-base font-medium" : "text-muted text-base"}>
          {intl.formatMessage({ id: `groceries.pantry.${words}` })}
        </Text>
        <Text className="text-muted text-sm tabular-nums">{code}</Text>
      </View>
      {asking ? (
        <PillButton
          compact
          accessibilityLabel={intl.formatMessage({ id: "groceries.pantry.chooseFood" }, { code })}
          label={intl.formatMessage({ id: "groceries.pantry.choose" })}
          testID="pantry-to-add-choose"
          onPress={onOpen}
        />
      ) : null}
    </>
  );
}

/** The accent behind a row just read from speech, which fades to the card's own colour. */
function FreshGround({ fresh }: { fresh: boolean }) {
  const shown = useSharedValue(fresh ? 1 : 0);
  const style = useAnimatedStyle(() => ({ opacity: shown.get() }));

  useEffect(() => shown.set(timedTo(0, 600, { delay: 1500, keep: true })), [shown]);

  return <Animated.View className="bg-accent-soft" style={[StyleSheet.absoluteFill, style]} />;
}

/** A row of a "to add" list: a tap corrects it, a long press or VoiceOver's action takes it off.
 * An `after` button beside it is reached on its own, under it where text is large. */
export function ToAddRowShell({
  label,
  first,
  fresh,
  testID,
  after,
  find,
  onOpen,
  onRemove,
  children,
}: {
  label: string;
  first: boolean;
  /** Shown for the first time where the list marks its new rows; else undefined. */
  fresh?: boolean;
  testID: string;
  after?: ReactNode;
  /** The row's find on the photo above, which a first tap lights; `ref` is the row, to scroll to. */
  find?: { lit: boolean; onLight: () => void; ref: Ref<ViewInstance> };
  onOpen: () => void;
  onRemove: () => void;
  children: ReactNode;
}) {
  const intl = useIntl();
  const stacked = useLargeText();
  const removeLabel = intl.formatMessage({ id: "common.actions.remove" });
  const ground = fresh === undefined ? null : <FreshGround fresh={fresh} />;
  const row = (
    // VoiceOver hears the row as one button: a tap corrects it, its Remove action takes it off.
    <View
      ref={find?.ref}
      accessible
      accessibilityActions={[{ name: "remove", label: removeLabel }]}
      accessibilityLabel={label}
      accessibilityRole="button"
      accessibilityState={find ? { selected: find.lit } : undefined}
      className={after && !stacked ? "min-w-0 flex-1" : undefined}
      testID={testID}
      onAccessibilityAction={({ nativeEvent }) => {
        if (nativeEvent.actionName === "remove") onRemove();
      }}
      onAccessibilityTap={onOpen}
    >
      <NativeMenu
        items={[
          {
            key: "remove",
            label: removeLabel,
            systemImage: "trash",
            destructive: true,
            onPress: onRemove,
          },
        ]}
        label={label}
        testID={`${testID}-menu`}
        onPress={find && !find.lit ? find.onLight : onOpen}
      >
        {/* Opaque, as the long press lifts a snapshot of the row. */}
        <View className="bg-sand">
          {ground}
          <SliceHairline first={first} />
          {find?.lit ? (
            // The box's own outline, as the tint alone is faint in one theme or the other.
            <View
              className="border-success bg-success/15 absolute inset-0.5 rounded-2xl border-2"
              testID="pantry-row-lit"
            />
          ) : null}
          <View className="min-h-14 flex-row items-center gap-3 px-3.5 py-2">{children}</View>
        </View>
      </NativeMenu>
    </View>
  );

  if (!after) return row;

  return (
    <View className={stacked ? "" : "flex-row"}>
      {row}
      <View className={`justify-center pr-3 ${stacked ? "items-start pb-3 pl-3.5" : ""}`}>
        {ground}
        {first || stacked ? null : <View className="bg-line absolute top-0 right-0 left-0 h-px" />}
        {after}
      </View>
    </View>
  );
}

function Row({
  row,
  first,
  fresh,
  iconId,
  find,
  onOpen,
  onRemove,
}: {
  row: ToAddRow;
  first: boolean;
  fresh?: boolean;
  iconId: string | null;
  find?: ComponentProps<typeof ToAddRowShell>["find"];
  onOpen: () => void;
  onRemove: () => void;
}) {
  const intl = useIntl();
  const stacked = useLargeText();
  const { toAdd } = usePantryStockText();
  const { words, code } = scannedCode(row);
  const label =
    row.status === "food"
      ? toAdd(row).label
      : `${intl.formatMessage({ id: `groceries.pantry.${words}` })} ${code}`;

  return (
    <ToAddRowShell
      find={find}
      first={first}
      fresh={fresh}
      label={label}
      testID="pantry-to-add-row"
      onOpen={onOpen}
      onRemove={onRemove}
    >
      {row.status === "food" ? (
        <FoodRow iconId={iconId} row={row} stacked={stacked} />
      ) : (
        <CodeRow row={row} onOpen={onOpen} />
      )}
    </ToAddRowShell>
  );
}

function FoodRow({
  row,
  stacked,
  iconId,
}: {
  row: Extract<ToAddRow, { status: "food" }>;
  stacked: boolean;
  iconId: string | null;
}) {
  const { name, amount, chip: chipText } = usePantryStockText().toAdd(row);
  const chip = <DateChip date={row.expiryDate} text={chipText} />;

  return (
    <>
      <IngredientIcon ingredientId={iconId} />
      <View className="min-w-0 flex-1 items-start">
        <Text className="text-foreground text-base">{name}</Text>
        {amount ? <Text className="text-muted text-sm">{amount}</Text> : null}
        {stacked ? <View className="pt-1">{chip}</View> : null}
      </View>
      {stacked ? null : chip}
    </>
  );
}

/** The rows waiting for Add, each opening its step on a tap and removed by a long press; `heading`
 * false leaves the heading and its scanned `packs` to the screen. `children` are rows after them. */
export function ToAddList({
  rows,
  packs,
  heading = true,
  markNew = false,
  photos,
  iconOf,
  onOpen,
  onRemove,
  children,
}: {
  rows: readonly ToAddRow[];
  packs: number;
  heading?: boolean;
  /** A row that joins the list is briefly on the accent. */
  markNew?: boolean;
  /** The photos the rows' finds are on, while one is on screen, and each find's row by its key. */
  photos?: Pick<Photos, "photos" | "lit" | "light"> & {
    rowRef: (key: string) => Ref<ViewInstance>;
  };
  /** The Ingredient whose icon a row's food shows. */
  iconOf: (food: ToAddFood) => string | null;
  onOpen: (row: ToAddRow) => void;
  onRemove: (row: ToAddRow) => void;
  children?: ReactNode;
}) {
  const intl = useIntl();
  const { fresh } = useFreshRows(
    rows.map((row) => ({ key: row.key, value: row })),
    true
  );

  const findOf = (key: string) =>
    photos?.photos.some((photo) => boxedFinds(photo).some(({ row }) => row === key))
      ? { lit: photos.lit === key, onLight: () => photos.light(key), ref: photos.rowRef(key) }
      : undefined;

  if (rows.length === 0 && !children) return null;

  return (
    <View className="gap-2">
      {heading ? (
        <View className="flex-row items-baseline justify-between gap-2">
          <SectionLabel className="uppercase">
            {intl.formatMessage({ id: "groceries.pantry.toAdd" })}
          </SectionLabel>
          {packs > 0 ? (
            <Text className="text-muted px-2 text-[13px]" testID="pantry-scanned-packs">
              {intl.formatMessage({ id: "groceries.pantry.packs" }, { count: packs })}
            </Text>
          ) : null}
        </View>
      ) : null}
      <Card>
        {rows.map((row, index) => (
          <Row
            key={row.key}
            find={findOf(row.key)}
            first={index === 0}
            fresh={markNew ? fresh.has(row) : undefined}
            iconId={row.status === "food" ? iconOf(row.food) : null}
            row={row}
            onOpen={() => onOpen(row)}
            onRemove={() => onRemove(row)}
          />
        ))}
        {children}
      </Card>
    </View>
  );
}
