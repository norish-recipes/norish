"use client";

import type { ClipboardEvent, ReactNode } from "react";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import Panel, { usePanelHeight } from "@/components/Panel/Panel";
import { ActionButton, ActionButtonGroup } from "@/components/shared/action-button";
import {
  CompletionButtons,
  GhostText,
  useCompletionField,
} from "@/components/shared/completion-field";
import { NeedsConnection } from "@/features/groceries/components/needs-connection";
import {
  ListeningView,
  SpeakButton,
  UnreadRows,
} from "@/features/groceries/components/speaking/listening-view";
import { useHasDevice } from "@/features/groceries/hooks/use-has-device";
import { useListening } from "@/features/groceries/hooks/use-listening";
import { useProductChoice } from "@/features/groceries/hooks/use-product-choice";
import { useSpokenLanguage } from "@/features/groceries/hooks/use-spoken-language";
import { useUnitFormatter } from "@/hooks/use-unit-formatter";
import { ChevronLeftIcon } from "@heroicons/react/16/solid";
import { Button, Input } from "@heroui/react";
import { useTranslations } from "next-intl";

import type { GroceryToAdd } from "@norish/shared-react/groceries";
import type { HouseholdMark } from "@norish/shared-react/offline";
import type { StoreDto } from "@norish/shared/contracts";
import type { RecurrencePattern } from "@norish/shared/contracts/recurrence";
import {
  talkTold,
  useAisleChoice,
  useGroceriesToAdd,
  useGroceryCompletions,
  useGroceryFormState,
  useRecurrenceDetection,
  useUsuals,
} from "@norish/shared-react/groceries";
import { useConnectivity } from "@norish/shared-react/offline/react";
import { useHousehold, usePermissions } from "@norish/shared-react/reader";

import { AisleSelector } from "./aisle-selector";
import { CorrectGrocery } from "./correct-grocery";
import { GroceriesToAdd } from "./groceries-to-add";
import { GroceryProductField } from "./grocery-product-field";
import { GroceryRecurrenceControl } from "./grocery-recurrence-control";
import { RecurrencePanel } from "./recurrence-panel";
import { StoreSelector } from "./store-selector";
import { UsualsList, UsualsRow } from "./usuals";

/** What shows in the form's place: the listening view, or a row's text, which goes `back` to where
 * the row was opened. */
type SpeakingStep = { kind: "speaking" };
type RowStep = HouseholdMark & {
  kind: "row";
  line: GroceryToAdd;
  text: string;
  back: SpeakingStep | null;
};
/** The list of all usuals, as tall as the form it replaces. */
type UsualsStep = HouseholdMark & { kind: "usuals"; height: number };
type Step = SpeakingStep | RowStep | UsualsStep | null;

const SPEAKING: SpeakingStep = { kind: "speaking" };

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

/** Add groceries: one typed at a time, with its Store and repeat, or several spoken into a list. */
export default function AddGroceryPanel({ open, onOpenChange, ...props }: AddGroceryPanelProps) {
  const t = useTranslations("groceries.panel");
  const tUsuals = useTranslations("groceries.usuals");
  const tActions = useTranslations("common.actions");
  const household = useHousehold().household?.id ?? null;
  const [asked, setAsked] = useState<Step>(null);
  // A row's step goes with its list, which a household switch empties.
  const step = asked?.kind === "speaking" || asked?.household === household ? asked : null;
  const [wasOpen, setWasOpen] = useState(false);
  const [opening, setOpening] = useState(0);

  // Each opening starts empty, with content of its own.
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setOpening(opening + 1);
      setAsked(null);
    }
  }

  const title = () => {
    switch (step?.kind) {
      case "row":
        return t("editTitle");
      case "usuals":
        return tUsuals("title");
      default:
        return t("addTitle");
    }
  };

  return (
    <Panel
      open={open}
      title={title()}
      height={step?.kind === "usuals" ? step.height : undefined}
      titleStart={
        step === null ? null : (
          <Button
            isIconOnly
            aria-label={tActions("back")}
            // No taller than the title beside it, so a view keeps the panel's height.
            className="-my-0.5 rounded-full"
            size="sm"
            variant="tertiary"
            onPress={() => setAsked(step.kind === "row" ? step.back : null)}
          >
            <ChevronLeftIcon className="size-5 rtl:rotate-180" />
          </Button>
        )
      }
      onOpenChange={onOpenChange}
    >
      <AddGroceryContent key={opening} {...props} open={open} step={step} onStep={setAsked} />
    </Panel>
  );
}

/** The panel's content, mounted while it is open. */
function AddGroceryContent({
  open,
  step,
  onStep,
  stores,
  onCreate,
  onCreateRecurring,
}: Omit<AddGroceryPanelProps, "onOpenChange"> & {
  step: Step;
  onStep: (step: Step) => void;
}) {
  const t = useTranslations("groceries.panel");
  const tPantry = useTranslations("groceries.pantry");
  const tActions = useTranslations("common.actions");
  const { formatUnitOnly } = useUnitFormatter();
  const list = useGroceriesToAdd();
  const { isOffline } = useConnectivity();
  const canTranscribe = usePermissions((permissions) => permissions.canTranscribe);
  const canSpeak = useHasDevice("audioinput") && canTranscribe;
  const spoken = useSpokenLanguage();
  const [told, setTold] = useState("");
  const listening = useListening(
    list,
    spoken.locale,
    open && step?.kind === "speaking",
    (count, failed) => setTold(talkTold(tPantry, count, failed)),
    // Add is done: back to the field.
    () => {
      if (step?.kind === "speaking") onStep(null);
    }
  );
  const closing = useEffectEvent(listening.discard);

  useEffect(() => {
    if (!open) closing();
  }, [open]);

  const [purchaseAmount, setPurchaseAmount] = useState<number | null>(null);
  const [recurrencePanelOpen, setRecurrencePanelOpen] = useState(false);
  const [selectedStoreId, setSelectedStoreId] = useState<string | null>(null);
  // Whether what is typed in the product field could be saved as it stands.
  const [productValid, setProductValid] = useState(true);
  // One per grocery added, so the panel that stays open for the next one is
  // not still showing the last one's product.
  const [added, setAdded] = useState(0);
  const nameRef = useRef<HTMLInputElement>(null);
  const panelHeight = usePanelHeight();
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
  const usuals = useUsuals();
  const { detectedPattern } = useRecurrenceDetection({
    itemName,
    enabled: open && !recurrencePanelOpen,
  });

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
  const trimmed = itemName.trim();
  // Several foods typed: they go to the list to be checked, not straight on.
  const foods = list.read(itemName);
  const several = foods.length > 1;
  const typedReady = trimmed !== "" && productValid;
  const canAdd = several || typedReady || list.canSave;
  const fillList = (named: string[]) => {
    setItemName(list.fill(named));
    setPurchaseAmount(null);
  };
  /** A one-line field drops a paste's line breaks, so a pasted list is read before it can. */
  const paste = (event: ClipboardEvent<HTMLInputElement>) => {
    const pasted = event.clipboardData.getData("text");

    if (!/[\r\n]/.test(pasted)) return;
    event.preventDefault();
    const { value, selectionStart, selectionEnd } = event.currentTarget;
    const named = list.read(
      value.slice(0, selectionStart ?? value.length) +
        pasted +
        value.slice(selectionEnd ?? value.length)
    );

    if (named.length > 1) fillList(named);
    else setItemName(named[0] ?? "");
  };
  const addTyped = () => {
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
    // Keep the store selection for batch adding to same store
  };
  /** Adds what is typed and the rows of the list; the panel stays open for the next ones. */
  const handleSubmit = () => {
    if (!canAdd) return;
    if (several) {
      fillList(foods);
      nameRef.current?.focus();

      return;
    }

    listening.stop();
    list.add(typedReady ? addTyped : null, listening.saved);
    // The name field is where the next grocery goes, however this one was added.
    nameRef.current?.focus();
  };
  /** Adds a usual to the Store chosen here; the next one takes its place. */
  const addUsual = (name: string) => usuals.add(name, selectedStoreId);
  // The list takes the form's place at the same height.
  const showUsuals = () =>
    onStep({ kind: "usuals", household: list.household, height: panelHeight() });
  const offersUsuals = trimmed === "" && !confirmedPattern && usuals.chips.length > 0;
  const handleRecurrenceSave = (pattern: RecurrencePattern | null) => {
    setConfirmedPattern(pattern);
    setRecurrencePanelOpen(false);
  };
  const listen = () => {
    setTold("");
    listening.start();
    onStep(SPEAKING);
  };
  // The rows have Stores of their own: the form's fields are for a typed grocery.
  const showsForm = !several && (trimmed !== "" || list.rows.length === 0);
  const toAdd = (from: SpeakingStep | null) => (
    <GroceriesToAdd
      lines={list.lines}
      markNew={from !== null}
      stores={stores}
      onOpen={(line) =>
        onStep({
          kind: "row",
          household: list.household,
          line,
          text: list.open(line, formatUnitOnly),
          back: from,
        })
      }
      onRemove={(line) => {
        list.remove(line.key);
        if (from === null) nameRef.current?.focus();
      }}
      onStore={(line, storeId) => list.setStore(line.key, storeId)}
    >
      {listening.parts.length > 0 ? (
        <UnreadRows offline={isOffline} phrases={listening.parts} onTryAgain={listening.tryAgain} />
      ) : null}
    </GroceriesToAdd>
  );
  const footer = (
    <Panel.Footer>
      <ActionButtonGroup>
        <ActionButton action="add" isDisabled={!canAdd} onPress={handleSubmit}>
          {tActions("add")}
        </ActionButton>
      </ActionButtonGroup>
    </Panel.Footer>
  );

  const view = (): ReactNode => {
    switch (step?.kind) {
      case "speaking":
        return (
          <>
            <ListeningView
              listening={listening}
              noFoodsLine={t("noGroceriesHeard")}
              offline={isOffline}
              rows={list.rows}
              spoken={spoken}
              onStart={listen}
            >
              {toAdd(SPEAKING)}
            </ListeningView>
            {footer}
          </>
        );
      case "usuals":
        return (
          <Panel.Body>
            <UsualsList usuals={usuals.all} onAdd={addUsual} />
          </Panel.Body>
        );
      case "row":
        return (
          <CorrectGrocery
            line={step.line}
            list={list}
            text={step.text}
            onDone={() => onStep(step.back)}
          />
        );
    }

    return (
      <>
        <Panel.Body sections>
          <div className="flex flex-col gap-2">
            <div className="flex items-center gap-2">
              <div className="relative min-w-0 flex-1">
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
                  onPaste={paste}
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
              {canSpeak ? <SpeakButton offline={isOffline} onPress={listen} /> : null}
            </div>
            {canSpeak && isOffline ? (
              <NeedsConnection className="ps-1">{tPantry("speakNeedsConnection")}</NeedsConnection>
            ) : null}
            <CompletionButtons field={field} shows="text" />
          </div>

          {showsForm ? (
            <>
              {offersUsuals ? (
                <UsualsRow
                  usuals={usuals.chips}
                  onAdd={(name) => {
                    addUsual(name);
                    nameRef.current?.focus();
                  }}
                  onShowAll={showUsuals}
                />
              ) : (
                // How often it comes back, right under what it is
                <GroceryRecurrenceControl
                  confirmedPattern={confirmedPattern}
                  detectedPattern={detectedPattern}
                  itemName={itemName}
                  onConfirmDetected={handleConfirmPattern}
                  onEdit={() => setRecurrencePanelOpen(true)}
                  onRemove={handleRemovePattern}
                />
              )}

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
            </>
          ) : null}
          {toAdd(null)}
        </Panel.Body>
        {footer}

        <RecurrencePanel
          nested
          initialPattern={confirmedPattern}
          open={open && recurrencePanelOpen}
          returnToPreviousPanel={() => setRecurrencePanelOpen(false)}
          onOpenChange={setRecurrencePanelOpen}
          onSave={handleRecurrenceSave}
        />
      </>
    );
  };

  // A live region over every step, so a talk's result is said once wherever it lands.
  return (
    <>
      <p aria-live="polite" className="sr-only" data-testid="talk-told">
        {told}
      </p>
      {view()}
    </>
  );
}
