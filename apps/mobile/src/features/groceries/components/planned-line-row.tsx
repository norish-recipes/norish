import type { Input } from "heroui-native";
import type { ComponentRef, ReactNode } from "react";
import React from "react";
import { Pressable, View } from "react-native";
import { amountNameLabel } from "@/components/amount-name";
import {
  GROCERY_LINE_ROW,
  GroceryLineEnd,
  GroceryLineText,
  useLineStock,
} from "@/components/grocery-line-row";
import { Ionicons } from "@/components/icon";
import { SheetInput } from "@/components/sheet-input";
import { SliceHairline } from "@/components/slice-row";
import { Tick } from "@/components/tick";
import { useFocusOnMount } from "@/hooks/use-focus-on-mount";
import { useTokenColor } from "@/hooks/use-token-color";
import { useText } from "@/lib/i18n/use-text";
import { spokenLabel } from "@/lib/spoken-label";
import { useIntl } from "react-intl";

import type { MealGroceriesChoice, MealLine, TickState } from "@norish/shared-react/groceries";
import { useUnitFormatter } from "@norish/shared-react/recipes";
import { formatEditableIngredient } from "@norish/shared/lib/grocery-lines";

import type { OpenDraft } from "../hooks/use-line-draft";
import { useLineDraft } from "../hooks/use-line-draft";

/** The rows of Add planned meals share one tick: 24 pt, under a 44 pt press. */
export function RowTick({
  ticked,
  label,
  testID,
  onPress,
}: {
  ticked: TickState;
  label: string;
  testID: string;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityLabel={label}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: ticked === "some" ? "mixed" : ticked === "all" }}
      hitSlop={10}
      testID={testID}
      onPress={onPress}
    >
      <Tick partial={ticked === "some"} selected={ticked === "all"} />
    </Pressable>
  );
}

/** At a row's end: whether it is open. The row itself is the button. */
export function RowChevron({ isOpen }: { isOpen: boolean }) {
  return (
    <Ionicons
      color={useTokenColor("muted")}
      name={isOpen ? "chevron-up" : "chevron-down"}
      size={16}
    />
  );
}

/** A row's text while it is rewritten, typed in at once. */
function LineField({
  value,
  label,
  testID,
  onChange,
  onSubmit,
}: {
  value: string;
  label: string;
  testID: string;
  onChange: (value: string) => void;
  onSubmit: () => void;
}) {
  const fieldRef = useFocusOnMount<ComponentRef<typeof Input>>();

  return (
    <View className="min-w-0 flex-1">
      <SheetInput
        ref={fieldRef}
        accessibilityLabel={label}
        returnKeyType="done"
        testID={testID}
        value={value}
        onBlur={onSubmit}
        onChangeText={onChange}
      />
    </View>
  );
}

/** One food of Add planned meals: its tick, then its text, which a press opens to be rewritten, or,
 * with `expand`, opens and closes what the row holds. */
export function PlannedLineRow({
  line,
  shown = line,
  ticked,
  choice,
  detail,
  spokenDetail,
  expand,
  openDraftRef,
  testID,
  onToggle,
}: {
  line: MealLine;
  /** What the row says of several lines together, in place of its one line. */
  shown?: Pick<MealLine, "name" | "amount" | "unit">;
  ticked: TickState;
  choice: MealGroceriesChoice;
  /** Under the name: whose line it is, and how a screen reader says it. */
  detail?: ReactNode;
  spokenDetail?: string;
  expand?: { isOpen: boolean; onPress: () => void };
  openDraftRef: OpenDraft;
  testID: string;
  onToggle: () => void;
}) {
  const intl = useIntl();
  const text = useText();
  const { formatSpacedAmountUnit, formatUnitOnly } = useUnitFormatter(intl.locale);
  const { stock, spoken } = useLineStock(line.stock);
  const startText = formatEditableIngredient(shown, formatUnitOnly);
  const { draft, setDraft, submit } = useLineDraft(startText, openDraftRef, (next) =>
    choice.edit(line, next)
  );
  const amount = formatSpacedAmountUnit(shown.amount, shown.unit);
  const label = amountNameLabel(amount, shown.name);

  return (
    <View className={GROCERY_LINE_ROW}>
      <SliceHairline first={false} />
      <RowTick label={label} testID={`${testID}-tick`} ticked={ticked} onPress={onToggle} />
      {draft === null ? (
        <Pressable
          accessibilityHint={expand ? undefined : text("groceries.mobile.editTitle")}
          accessibilityLabel={spokenLabel(spoken(label), spokenDetail)}
          accessibilityRole="button"
          accessibilityState={expand ? { expanded: expand.isOpen } : undefined}
          className="min-h-11 min-w-0 flex-1 flex-row items-center gap-3"
          testID={testID}
          onPress={expand ? expand.onPress : () => setDraft(startText)}
        >
          <GroceryLineText
            amount={amount}
            detail={detail}
            name={shown.name}
            stock={stock}
            testID={testID}
          />
          {expand ? <RowChevron isOpen={expand.isOpen} /> : null}
        </Pressable>
      ) : (
        <LineField
          label={shown.name}
          testID={`${testID}-field`}
          value={draft}
          onChange={setDraft}
          onSubmit={submit}
        />
      )}
      <GroceryLineEnd
        canKeep={choice.canKeep(line)}
        testID={testID}
        onKeep={() => choice.keep(line)}
        onTheList={choice.isOnTheList(line)}
      />
    </View>
  );
}
