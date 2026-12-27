import type { SheetActions } from "@/components/modal-header";
import type { ReactNode } from "react";
import React, { useState } from "react";
import { Card, CardRow } from "@/components/card";
import { destructiveAction } from "@/components/modal-header";
import { Sheet, SheetBody } from "@/components/sheet";
import { useResolvedColorScheme } from "@/hooks/use-resolved-color-scheme";
import { useText } from "@/lib/i18n/use-text";

import type { AisleDto, StoreDto } from "@norish/shared/contracts";
import type { RecurrencePattern } from "@norish/shared/contracts/recurrence";
import { sortAisles } from "@norish/shared/lib/aisles";

import { useAfterKeyboard } from "../hooks/use-after-keyboard";
import { useRecurrenceLabel } from "../hooks/use-recurrence-label";
import { storeColorIn } from "../hooks/use-store-color";
import { ChoiceList } from "./choice-list";
import { RepeatPills } from "./form-parts";
import { RepeatBody } from "./repeat-view";

type Step = "form" | "repeat" | "store" | "aisle" | "product";

/** The Store picker: `noStoreLabelId`'s choice, then the household's Stores in its order. */
export function StoreChoices({
  stores,
  value,
  noStoreLabelId,
  onPick,
}: {
  stores: readonly StoreDto[];
  value: string | null;
  noStoreLabelId: string;
  onPick: (storeId: string | null) => void;
}) {
  const text = useText();
  const scheme = useResolvedColorScheme();

  return (
    <ChoiceList
      choices={[
        { id: null, label: text(noStoreLabelId) },
        ...[...stores]
          .sort((a, b) => a.sortOrder - b.sortOrder)
          .map(({ id, name, color }) => ({ id, label: name, color: storeColorIn(scheme, color) })),
      ]}
      prefix="store"
      value={value}
      onPick={onPick}
    />
  );
}

/** The add and edit sheets' shell. The form is one view; Repeat, Store and Aisle replace it
 * inside the same sheet, the header going back, so a pick returns to what was typed. */
export function GrocerySheet({
  name,
  title,
  subtitle,
  field,
  product,
  productStep,
  stores,
  storeId,
  noStoreLabelId,
  onStore,
  aisles,
  aisleId,
  onAisle,
  detected,
  repeat,
  onConfirmDetected,
  onRepeat,
  toAdd,
  fieldsHidden = false,
  trailingRows,
  keyboardBar,
  actions,
  onOpenStep,
  onLayout,
}: {
  /** The testID prefix: `<name>-sheet`. */
  name: string;
  title: string;
  subtitle?: string;
  field: ReactNode;
  /** What sits under the field, such as where the grocery came from. */
  /** The Store Product the grocery is priced by, the form's first row; `open` shows its search. */
  product?: (open: () => void) => ReactNode;
  /** The product search that replaces the form, given what goes back to it. */
  productStep?: (back: () => void) => ReactNode;
  stores: readonly StoreDto[];
  storeId: string | null;
  noStoreLabelId: string;
  onStore: (storeId: string | null) => void;
  /** The held Store's aisles; empty where there is no Aisle row to show. */
  aisles: readonly AisleDto[];
  aisleId: string | null;
  onAisle: (aisleId: string | null) => void;
  detected: RecurrencePattern | null;
  /** The confirmed repeat, if any. */
  repeat: RecurrencePattern | null;
  onConfirmDetected: () => void;
  onRepeat: (pattern: RecurrencePattern | null) => void;
  /** The "to add" list; with `fieldsHidden` it takes the place of the typed grocery's own rows. */
  toAdd?: ReactNode;
  fieldsHidden?: boolean;
  trailingRows?: ReactNode;
  /** The sheet's bottom row, after the body: directly above the keyboard. */
  keyboardBar?: ReactNode;
  /** The form view's header: its confirm, Save, and any other actions. */
  actions: SheetActions;
  /** Told as Repeat, Store or Aisle takes the form's place. */
  onOpenStep?: () => void;
  /** The form view's size, for a view that takes its place. */
  onLayout?: React.ComponentProps<typeof Sheet>["onLayout"];
}) {
  const recurrence = useRecurrenceLabel();
  const [step, setStep] = useState<Step>("form");
  const afterKeyboard = useAfterKeyboard();
  // The form's field holds the keyboard; a step shows once it is down.
  const setView = (next: Step) => {
    if (next !== "form") onOpenStep?.();
    afterKeyboard(() => setStep(next));
  };
  const [draft, setDraft] = useState<RecurrencePattern | null>(null);
  const text = useText();
  const store = stores.find((candidate) => candidate.id === storeId) ?? null;
  const scheme = useResolvedColorScheme();
  const aisle = aisles.find((candidate) => candidate.id === aisleId) ?? null;
  const openRepeat = () => {
    setDraft(repeat);
    setView("repeat");
  };
  const back = () => setView("form");

  const steps: Record<Step, ReactNode> = {
    form: (
      <Sheet {...actions} name={name} subtitle={subtitle} title={title} onLayout={onLayout}>
        <SheetBody contentClassName="gap-3">
          {field}
          {fieldsHidden ? (
            <>
              {toAdd}
              <Card>{trailingRows}</Card>
            </>
          ) : (
            <>
              <RepeatPills
                confirmed={repeat}
                detected={repeat ? null : detected}
                onConfirmDetected={onConfirmDetected}
                onEdit={openRepeat}
                onRemove={() => onRepeat(null)}
              />
              <Card>
                {product?.(() => setView("product"))}
                <CardRow
                  dotColor={storeColorIn(scheme, store?.color)}
                  first={!product}
                  label={text("groceries.mobile.store")}
                  testID={`${name}-store`}
                  value={store?.name ?? text(noStoreLabelId)}
                  onPress={() => setView("store")}
                />
                {aisles.length > 0 ? (
                  <CardRow
                    label={text("groceries.panel.aisle")}
                    testID={`${name}-aisle`}
                    value={aisle?.name ?? text("groceries.panel.noAisle")}
                    onPress={() => setView("aisle")}
                  />
                ) : null}
                <CardRow
                  label={text("common.recurrence.title")}
                  testID={`${name}-repeat`}
                  value={repeat ? recurrence(repeat) : text("groceries.mobile.never")}
                  onPress={openRepeat}
                />
                {trailingRows}
              </Card>
              {toAdd}
            </>
          )}
        </SheetBody>
        {keyboardBar}
      </Sheet>
    ),
    repeat: (
      <Sheet
        back
        confirm={{
          label: text("common.actions.done"),
          disabled: !draft,
          onPress: () => {
            onRepeat(draft);
            back();
          },
        }}
        name={`${name}-repeat`}
        secondary={
          repeat
            ? [
                destructiveAction(text("common.actions.remove"), () => {
                  onRepeat(null);
                  back();
                }),
              ]
            : []
        }
        title={text("common.recurrence.title")}
        onClose={back}
      >
        <RepeatBody pattern={draft} onChange={setDraft} />
      </Sheet>
    ),
    product: productStep?.(back),
    store: (
      <Sheet back name={`${name}-store`} title={text("groceries.mobile.store")} onClose={back}>
        <StoreChoices
          noStoreLabelId={noStoreLabelId}
          stores={stores}
          value={storeId}
          onPick={(id) => {
            onStore(id);
            back();
          }}
        />
      </Sheet>
    ),
    aisle: (
      <Sheet back name={`${name}-aisle`} title={text("groceries.panel.aisle")} onClose={back}>
        <ChoiceList
          choices={[
            { id: null, label: text("groceries.panel.noAisle") },
            ...sortAisles(aisles).map((candidate) => ({
              id: candidate.id,
              label: candidate.name,
            })),
          ]}
          prefix="aisle"
          value={aisleId}
          onPick={(id) => {
            onAisle(id);
            back();
          }}
        />
      </Sheet>
    ),
  };

  return steps[step] ?? steps.form;
}
