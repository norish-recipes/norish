import type { ReactNode } from "react";
import React, { useRef, useState } from "react";
import { Text, View } from "react-native";
import { Card } from "@/components/card";
import { IngredientIcon, IngredientIconSlots } from "@/components/ingredient-icon";
import { PillButton } from "@/components/pill-button";
import { FitSheet } from "@/components/sheet";
import { closeSheet } from "@/lib/after-sheet";
import { successNotification } from "@/lib/haptics";
import { useIntl } from "react-intl";

import type { ToAddFood } from "@norish/shared-react/groceries";
import type { PantryStock } from "@norish/shared/lib/pantry";
import { useIngredientIcons } from "@norish/shared-react/ingredients";
import { foodDisplayName } from "@norish/shared/lib/ingredient-names";
import { isHoldablePantryAmount } from "@norish/shared/lib/pantry";

import { useAfterKeyboard } from "../hooks/use-after-keyboard";
import { usePantryAddSheet } from "../utils/pantry-add-requests";
import { StockFields } from "./stock-fields";

/** A step's sheet with its Done. Done acts once: the sheet stays up until the keyboard is down.
 * `onDone` is false where the list refused it. */
export function StepSheet({
  title,
  ready,
  onDone,
  children,
}: {
  title: string;
  ready: boolean;
  onDone?: () => boolean;
  children: ReactNode;
}) {
  const intl = useIntl();
  const afterKeyboard = useAfterKeyboard();
  const doneRef = useRef(false);

  return (
    <FitSheet
      confirm={{
        label: intl.formatMessage({ id: "common.actions.done" }),
        disabled: !ready,
        onPress: () => {
          if (doneRef.current || !onDone?.()) return;
          doneRef.current = true;
          successNotification();
          afterKeyboard(closeSheet);
        },
      }}
      name="pantry-entry-step"
      title={title}
    >
      {children}
    </FitSheet>
  );
}

/** A food's amount, unit and Expiry Date. A scan asking for its food has the food field on top
 * (`top`), one whose food can be changed a Change button (`onChange`); `footnote` goes under. */
export function EntryStep({
  step,
  title,
  detail,
  top,
  footnote,
  ready = true,
  onChange,
  onDone,
}: {
  step: { food: ToAddFood | null; iconId: string | null; initial: PantryStock };
  title?: string;
  detail?: string;
  top?: ReactNode;
  footnote?: ReactNode;
  ready?: boolean;
  onChange?: () => void;
  onDone: (stock: PantryStock) => boolean;
}) {
  const intl = useIntl();
  const [stock, setStock] = useState(step.initial);
  const { food } = step;
  const foodId = step.iconId;
  const actions = usePantryAddSheet((state) => state.actions);

  // A food heard shows only an icon already here.
  useIngredientIcons(actions?.askedIcons([], step) ?? []);

  return (
    <StepSheet
      ready={ready && isHoldablePantryAmount(stock.amount)}
      title={title ?? (food === null ? "" : foodDisplayName(food, intl.locale))}
      onDone={() => onDone(stock)}
    >
      {top ??
        (food === null ? null : (
          <Card>
            <IngredientIconSlots rows={[{ foodId }]}>
              <View className="min-h-14 flex-row items-center gap-3 px-4 py-2">
                <IngredientIcon ingredientId={foodId} />
                <View className="min-w-0 flex-1">
                  <Text className="text-foreground text-base">
                    {foodDisplayName(food, intl.locale)}
                  </Text>
                  {detail ? <Text className="text-muted text-sm">{detail}</Text> : null}
                </View>
                {onChange ? (
                  <PillButton
                    compact
                    label={intl.formatMessage({ id: "groceries.pantry.change" })}
                    testID="pantry-scan-change"
                    onPress={onChange}
                  />
                ) : null}
              </View>
            </IngredientIconSlots>
          </Card>
        ))}
      <StockFields
        stock={stock}
        onChange={(given) => setStock((held) => ({ ...held, ...given }))}
      />
      {footnote}
    </StepSheet>
  );
}
