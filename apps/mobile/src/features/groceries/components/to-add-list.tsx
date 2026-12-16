import React from "react";
import { ActivityIndicator, Text, View } from "react-native";
import { Card } from "@/components/card";
import { Ionicons } from "@/components/icon";
import { IngredientIcon } from "@/components/ingredient-icon";
import { NativeMenu } from "@/components/native-menu";
import { PillButton } from "@/components/pill-button";
import { SectionLabel } from "@/components/section-label";
import { SliceHairline } from "@/components/slice-row";
import { useAccentTextColor } from "@/hooks/use-accent-text-color";
import { useLargeText } from "@/hooks/use-large-text";
import { usePantryStockText } from "@/hooks/use-pantry-stock-text";
import { useTokenColor } from "@/hooks/use-token-color";
import { useIntl } from "react-intl";

import type { ToAddFood, ToAddRow } from "@norish/shared-react/groceries";
import { useSpellingRules } from "@norish/shared-react/config";
import { iconFoodId } from "@norish/shared-react/groceries";
import { writtenBarcode } from "@norish/shared/lib/barcode";

/** What a scanned code's row says: "Which food is this?" or "Looking it up…". */
const codeWordsId = (row: ToAddRow) =>
  `groceries.pantry.${row.status === "asking" ? "whichFood" : "lookingUp"}`;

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
  const asking = row.status === "asking";
  const code = writtenBarcode(row.code ?? "");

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
          {intl.formatMessage({ id: codeWordsId(row) })}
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

function Row({
  row,
  first,
  known,
  onOpen,
  onRemove,
}: {
  row: ToAddRow;
  first: boolean;
  known: readonly ToAddFood[];
  onOpen: () => void;
  onRemove: () => void;
}) {
  const intl = useIntl();
  const stacked = useLargeText();
  const { toAdd } = usePantryStockText();
  const removeLabel = intl.formatMessage({ id: "common.actions.remove" });
  const label =
    row.status === "food"
      ? toAdd(row).label
      : `${intl.formatMessage({ id: codeWordsId(row) })} ${writtenBarcode(row.code ?? "")}`;

  return (
    // VoiceOver hears the row as one button: a tap corrects it, its Remove action takes it off.
    <View
      accessible
      accessibilityActions={[{ name: "remove", label: removeLabel }]}
      accessibilityLabel={label}
      accessibilityRole="button"
      testID="pantry-to-add-row"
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
        testID="pantry-to-add-row-menu"
        onPress={onOpen}
      >
        {/* Opaque, as the long press lifts a snapshot of the row. */}
        <View className="bg-sand">
          <SliceHairline first={first} />
          <View className="min-h-14 flex-row items-center gap-3 px-3.5 py-2">
            {row.status === "food" ? (
              <FoodRow known={known} row={row} stacked={stacked} />
            ) : (
              <CodeRow row={row} onOpen={onOpen} />
            )}
          </View>
        </View>
      </NativeMenu>
    </View>
  );
}

function FoodRow({
  row,
  stacked,
  known,
}: {
  row: Extract<ToAddRow, { status: "food" }>;
  stacked: boolean;
  known: readonly ToAddFood[];
}) {
  const rules = useSpellingRules();
  const { name, amount, chip: chipText } = usePantryStockText().toAdd(row);
  const chip = <DateChip date={row.expiryDate} text={chipText} />;

  return (
    <>
      <IngredientIcon ingredientId={iconFoodId(row.food, known, rules)} />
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
 * false leaves the heading and its scanned `packs` to the screen. */
export function ToAddList({
  rows,
  packs,
  heading = true,
  known,
  onOpen,
  onRemove,
}: {
  rows: readonly ToAddRow[];
  packs: number;
  heading?: boolean;
  /** Foods on hand, whose icon a row naming one shows. */
  known: readonly ToAddFood[];
  onOpen: (row: ToAddRow) => void;
  onRemove: (row: ToAddRow) => void;
}) {
  const intl = useIntl();

  if (rows.length === 0) return null;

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
            first={index === 0}
            known={known}
            row={row}
            onOpen={() => onOpen(row)}
            onRemove={() => onRemove(row)}
          />
        ))}
      </Card>
    </View>
  );
}
