"use client";

import { useRef, useState } from "react";
import Panel from "@/components/Panel/Panel";
import { ActionButton, ActionButtonGroup } from "@/components/shared/action-button";
import {
  CompletionButtons,
  GhostText,
  useCompletionField,
} from "@/components/shared/completion-field";
import { useProductChoice } from "@/features/groceries/hooks/use-product-choice";
import { Input } from "@heroui/react";
import { useTranslations } from "next-intl";

import type { StoreDto } from "@norish/shared/contracts";
import type { RecurrencePattern } from "@norish/shared/contracts/recurrence";
import {
  useAisleChoice,
  useGroceryCompletions,
  useGroceryFormState,
  useRecurrenceDetection,
} from "@norish/shared-react/groceries";

import { AisleSelector } from "./aisle-selector";
import { GroceryProductField } from "./grocery-product-field";
import { GroceryRecurrenceControl } from "./grocery-recurrence-control";
import { RecurrencePanel } from "./recurrence-panel";
import { StoreSelector } from "./store-selector";

type AddGroceryPanelProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  stores: StoreDto[];
  onCreate: (itemName: string, storeId?: string | null, purchaseAmount?: number | null) => void;
  onCreateRecurring: (
    itemName: string,
    pattern: RecurrencePattern,
    storeId?: string | null,
    purchaseAmount?: number | null
  ) => void;
};
export default function AddGroceryPanel({
  open,
  onOpenChange,
  stores,
  onCreate,
  onCreateRecurring,
}: AddGroceryPanelProps) {
  const t = useTranslations("groceries.panel");
  const tActions = useTranslations("common.actions");
  const [purchaseAmount, setPurchaseAmount] = useState<number | null>(null);
  const [recurrencePanelOpen, setRecurrencePanelOpen] = useState(false);
  const [selectedStoreId, setSelectedStoreId] = useState<string | null>(null);
  // Whether what is typed in the product field could be saved as it stands.
  const [productValid, setProductValid] = useState(true);
  // One per grocery added, so the panel that stays open for the next one is
  // not still showing the last one's product.
  const [added, setAdded] = useState(0);
  const [wasOpen, setWasOpen] = useState(open);
  const nameRef = useRef<HTMLInputElement>(null);
  const {
    itemName,
    setItemName,
    confirmedPattern,
    setConfirmedPattern,
    handleConfirmPattern,
    handleRemovePattern,
    reset,
  } = useGroceryFormState();
  // A Completion fills only the name; amount, unit and Store come from this add as always.
  const completions = useGroceryCompletions(itemName);
  const field = useCompletionField({
    value: itemName,
    completions,
    onValueChange: setItemName,
    inputRef: nameRef,
  });
  const { detectedPattern } = useRecurrenceDetection({
    itemName,
    enabled: open && !recurrencePanelOpen,
  });

  // Reset form when panel closes
  if (open !== wasOpen) {
    setWasOpen(open);
    if (!open) {
      reset();
      setPurchaseAmount(null);
      setSelectedStoreId(null);
      setProductValid(true);
    }
  }
  const price = useProductChoice({
    itemName,
    stores,
    selectedStoreId,
    resetOn: open,
  });
  // Where the chosen Store files this name; a new name can be taught to the
  // Store the moment it is typed.
  const aisle = useAisleChoice({
    groceryName: price.groceryName,
    ingredientId: price.ingredientId,
    store: price.store,
    resetOn: open,
  });
  const handleSubmit = () => {
    const trimmed = itemName.trim();

    if (!trimmed || !productValid) return;
    if (confirmedPattern) {
      onCreateRecurring(trimmed, confirmedPattern, selectedStoreId, purchaseAmount);
    } else {
      onCreate(trimmed, selectedStoreId, purchaseAmount);
    }

    // The picker's choice is written here and nowhere else — and the aisle
    // after the grocery is created, only where it differs from what the Store
    // remembered.
    price.commit();
    aisle.commit();

    // Reset form but keep panel open for batch adding; `commit` has already
    // put the price stage back.
    reset();
    setPurchaseAmount(null);
    setAdded((count) => count + 1);
    // The name field is where the next grocery goes, however this one was added.
    nameRef.current?.focus();
    // Keep the store selection for batch adding to same store
  };
  const handleRecurrenceSave = (pattern: RecurrencePattern | null) => {
    setConfirmedPattern(pattern);
    setRecurrencePanelOpen(false);
  };
  const handlePanelOpenChange = (isOpen: boolean) => {
    if (!isOpen) setRecurrencePanelOpen(false);
    onOpenChange(isOpen);
  };

  return (
    <>
      <Panel open={open} title={t("addTitle")} onOpenChange={handlePanelOpenChange}>
        <Panel.Body sections>
          <div className="flex flex-col gap-2">
            <div className="relative">
              <Input
                ref={nameRef}
                // Opening the panel is the ask to type a grocery; the drawer
                // mounts its content afresh on every open.
                // eslint-disable-next-line jsx-a11y-x/no-autofocus
                autoFocus
                className="h-12 text-base font-medium"
                placeholder={t("placeholder")}
                style={{
                  fontSize: "16px",
                }}
                value={itemName}
                variant="secondary"
                {...field.inputProps}
                onKeyDown={(e) => {
                  field.inputProps.onKeyDown(e);
                  // Enter adds exactly what was typed, never the ghost text.
                  if (e.key === "Enter") {
                    e.preventDefault();
                    handleSubmit();
                  }
                }}
              />
              <GhostText field={field} testId="grocery-ghost" />
            </div>
            <CompletionButtons field={field} shows="text" />
          </div>

          {/* How often it comes back, right under what it is */}
          <GroceryRecurrenceControl
            confirmedPattern={confirmedPattern}
            detectedPattern={detectedPattern}
            itemName={itemName}
            onConfirmDetected={handleConfirmPattern}
            onEdit={() => setRecurrencePanelOpen(true)}
            onRemove={handleRemovePattern}
          />

          {/* Store selection */}
          <StoreSelector
            label={t("storeOptional")}
            noStoreDescription={t("autoDetectFromHistory")}
            placeholder={t("autoDetectOrSelect")}
            selectedStoreId={selectedStoreId}
            stores={stores}
            onSelectionChange={setSelectedStoreId}
          />

          {/* Where in that shop this is found: only for a Store with aisles, once there is a name */}
          {price.store && aisle.aisles.length > 0 && price.groceryName !== "" && (
            <AisleSelector
              aisles={aisle.aisles}
              selectedAisleId={aisle.aisleId}
              onSelectionChange={aisle.setAisleId}
            />
          )}

          {/* Which of that shop's products this is */}
          {price.store && (
            <GroceryProductField
              // A different Store or next grocery is a new question: the field starts over.
              key={`${price.store.id}:${added}`}
              choice={price.choice}
              groceryName={price.groceryName}
              itemName={itemName}
              linkPending={price.linkPending}
              linkedProduct={price.linkedProduct}
              purchaseAmount={purchaseAmount}
              store={price.store}
              onChoice={price.setChoice}
              onPurchaseAmount={setPurchaseAmount}
              onValidityChange={setProductValid}
            />
          )}
        </Panel.Body>
        <Panel.Footer>
          <ActionButtonGroup>
            <ActionButton
              action="add"
              isDisabled={!itemName.trim() || !productValid}
              onPress={handleSubmit}
            >
              {tActions("add")}
            </ActionButton>
          </ActionButtonGroup>
        </Panel.Footer>

        <RecurrencePanel
          nested
          initialPattern={confirmedPattern}
          open={open && recurrencePanelOpen}
          returnToPreviousPanel={() => setRecurrencePanelOpen(false)}
          onOpenChange={setRecurrencePanelOpen}
          onSave={handleRecurrenceSave}
        />
      </Panel>
    </>
  );
}
