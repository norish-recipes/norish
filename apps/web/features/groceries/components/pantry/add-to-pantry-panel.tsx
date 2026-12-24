"use client";

import type { ScanKind } from "@/features/groceries/hooks/use-scan-kind";
import type { ReactNode } from "react";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import Panel from "@/components/Panel/Panel";
import { ActionButton, ActionButtonGroup } from "@/components/shared/action-button";
import UiSwitch from "@/components/shared/ui-switch";
import { NeedsConnection } from "@/features/groceries/components/needs-connection";
import {
  ListeningView,
  SpeakButton,
  UnreadRows,
} from "@/features/groceries/components/speaking/listening-view";
import { useHasDevice } from "@/features/groceries/hooks/use-has-device";
import { useListening } from "@/features/groceries/hooks/use-listening";
import { useScanKind } from "@/features/groceries/hooks/use-scan-kind";
import { useSpokenLanguage } from "@/features/groceries/hooks/use-spoken-language";
import { framePhoto, pickedPhoto } from "@/features/groceries/lib/grocery-photo";
import { usePantryOfferWords } from "@/hooks/use-pantry-stock-text";
import { ChevronLeftIcon } from "@heroicons/react/16/solid";
import { Button } from "@heroui/react";
import { useQueryClient } from "@tanstack/react-query";
import { useLocale, useTranslations } from "next-intl";

import type {
  PantryAddStart,
  PantryAddStep,
  PantryScanResult,
  ToAddFood,
  ToAddRow,
} from "@norish/shared-react/groceries";
import type { PantryIngredientDto } from "@norish/shared/contracts";
import { useSpellingRules } from "@norish/shared-react/config";
import { talkTold, useGroceryPhotos, usePantryAddScreen } from "@norish/shared-react/groceries";
import { useIngredientIcons, usePantryOffers } from "@norish/shared-react/ingredients";
import { mayRestore } from "@norish/shared-react/offline";
import { useConnectivity } from "@norish/shared-react/offline/react";
import { usePermissions } from "@norish/shared-react/reader";
import { foodDisplayName } from "@norish/shared/lib/ingredient-names";

import { OpenFoodFactsCredit, ScanButton, Viewfinder } from "./barcode-scanner";
import { EntryStep } from "./entry-step";
import { FromYourRecipes } from "./from-your-recipes";
import { OfferTiles } from "./offer-tiles";
import { PantryField } from "./pantry-field";
import { PhotoResult, PhotoStage, UnreadPhotoRow } from "./photo-stage";
import { LookingStep, RowEntryStep } from "./scan-step";
import { StockFields } from "./stock-fields";
import { ToAddList } from "./to-add-list";

/** The view a step's Back goes to, null for the list. */
type BackTo = "scanner" | "speaking" | null;
/** `changing` once Change asks for a row's food again. */
type Step = PantryAddStep & { detail?: string; changing?: boolean; back?: BackTo };
/** A scan's step, the held scan's or a scanned row's by its key; `changing` once Change asks for
 * its food again. */
type ScanAt = { scan: string; back: BackTo; changing?: boolean };
/** The step the panel opened at, which its content makes, as a step belongs to the list's household;
 * the scanner or the listening view; or a scan's step. */
type ShownStep = Step | ScanAt | "start" | "scanner" | "speaking" | null;

const isScan = (step: ShownStep): step is ScanAt =>
  typeof step === "object" && step !== null && "scan" in step;
const backOf = (step: ShownStep): BackTo =>
  (typeof step === "object" && step !== null && step.back) || null;

/** What a greyed button beside the field says it needs a connection for, by the key of its words. */
function needsConnection(scanKind: ScanKind | null, canSpeak: boolean) {
  if (scanKind === null) return "speakNeedsConnection";
  if (scanKind === "pickOrTakePhoto")
    return canSpeak ? "photosAndSpeakNeedConnection" : "photosNeedConnection";
  if (canSpeak) return "scanAndSpeakNeedConnection";

  return scanKind === "scan" ? "scanNeedsConnection" : "scanAndPhotosNeedConnection";
}

/**
 * Add to pantry: one text field over the "to add" list and the foods on offer. Nothing reaches the
 * Pantry until Add, which also adds a typed text as typed, resolved by the server.
 */
export function AddToPantryPanel({
  items,
  open,
  start = null,
  onClose,
}: {
  items: readonly PantryIngredientDto[];
  open: boolean;
  start?: PantryAddStart | null;
  onClose: () => void;
}) {
  const t = useTranslations("groceries.pantry");
  const tActions = useTranslations("common.actions");
  const locale = useLocale();
  const [step, setStep] = useState<ShownStep>(null);
  const foodStep =
    step === "start" ? start : typeof step === "object" && !isScan(step) ? step : null;
  const stepFood = foodStep?.food;
  const [scanTitle, setScanTitle] = useState("");
  const [wasOpen, setWasOpen] = useState(false);
  const [opening, setOpening] = useState(0);
  const scanKind = useScanKind();

  // Each opening starts on the list, or on the step it was asked for, with content of its own: one
  // made while the last closes would otherwise keep that content.
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setOpening(opening + 1);
      setStep(start?.step ? "start" : null);
    }
  }

  const title =
    step === "scanner"
      ? t(scanKind === null || scanKind === "scan" ? "scanBarcodes" : scanKind)
      : isScan(step)
        ? scanTitle
        : foodStep && "changing" in foodStep && foodStep.changing
          ? t("whichFood")
          : stepFood
            ? foodDisplayName(stepFood, locale)
            : t("add");

  return (
    <Panel
      open={open}
      title={title}
      titleStart={
        step !== null ? (
          <Button
            isIconOnly
            aria-label={tActions("back")}
            className="rounded-full"
            size="sm"
            variant="tertiary"
            onPress={() => setStep(backOf(step))}
          >
            <ChevronLeftIcon className="size-5 rtl:rotate-180" />
          </Button>
        ) : null
      }
      onOpenChange={(isOpen) => {
        if (!isOpen) onClose();
      }}
    >
      <AddToPantryContent
        key={opening}
        items={items}
        open={open}
        scanKind={scanKind}
        start={start}
        step={step}
        onClose={onClose}
        onStep={setStep}
        onTitle={setScanTitle}
      />
    </Panel>
  );
}

/** The panel's content, mounted while it is open: each opening starts with an empty list. */
function AddToPantryContent({
  items,
  open,
  scanKind,
  start,
  step,
  onStep,
  onTitle,
  onClose,
}: {
  items: readonly PantryIngredientDto[];
  /** False from the moment the panel starts closing, which stops the camera and microphone. */
  open: boolean;
  scanKind: ScanKind | null;
  start: PantryAddStart | null;
  step: ShownStep;
  onStep: (step: Exclude<ShownStep, "start">) => void;
  onTitle: (title: string) => void;
  onClose: () => void;
}) {
  const t = useTranslations("groceries.pantry");
  const tActions = useTranslations("common.actions");
  const locale = useLocale();
  const rules = useSpellingRules();
  const words = usePantryOfferWords();
  const queryClient = useQueryClient();
  const adding = usePantryAddScreen(items, locale, rules, start);
  const { field, list } = adding;
  const { isOffline } = useConnectivity();
  const canTranscribe = usePermissions((permissions) => permissions.canTranscribe);
  const canSpeak = useHasDevice("audioinput") && canTranscribe;
  const photos = useGroceryPhotos<Blob>(list, locale);
  const { toCamera } = photos;
  const pickerRef = useRef<HTMLInputElement>(null);
  const pickPhoto = () => pickerRef.current?.click();
  const { offers, matches } = usePantryOffers(field, items, words, { asTyped: true });
  const [startStep] = useState(() => {
    const step = adding.startStep();

    return step && { ...step, detail: t("fromYourRecipes") };
  });
  const shown =
    step === "start" ? startStep : typeof step === "object" && !isScan(step) ? step : null;
  const scanAt = isScan(step) ? step : null;
  const scanStep = scanAt && adding.scanStep(scanAt.scan);
  const [another, setAnother] = useState(false);
  const blank = field.draft.trim() === "";
  const fieldRef = useRef<HTMLInputElement>(null);
  const onList = step === null;
  const scanTitle =
    scanStep === null
      ? ""
      : scanStep.food !== null && !scanAt?.changing
        ? foodDisplayName(scanStep.food, locale)
        : t(scanStep.scan.looking ? "lookingUp" : "whichFood");
  const back = backOf(step);
  const spoken = useSpokenLanguage();
  const [told, setTold] = useState("");
  /** After a Save that left nothing: a photo not done with keeps the panel open. */
  const closeSaved = () => {
    if (!photos.pending) onClose();
  };
  // Where the Save that waits for a reading was made.
  const savedAtRef = useRef<ShownStep>(null);
  const listening = useListening(
    list,
    spoken.locale,
    open && step === "speaking",
    (count, failed) => setTold(talkTold(t, count, failed)),
    // Closes as Save would have; a food typed since, or another view, keeps it open.
    () => {
      if (blank && step === savedAtRef.current) closeSaved();
    }
  );
  const gone = isScan(step) && scanStep === null;
  // A food's step of the household left goes back to the list.
  const left = shown !== null && !mayRestore(queryClient, shown);
  const heldKey = list.held?.key;
  const onHeld = isScan(step) && step.scan === heldKey;
  const closing = useEffectEvent(() => {
    listening.discard();
    photos.stop();
  });
  const leave = useEffectEvent(() => {
    if (gone) onStep(back);
    if (left) onStep(null);
    if (heldKey && !onHeld) list.drop();
  });

  // The field has the focus on opening and on coming back from a food's step.
  useEffect(() => {
    if (onList) fieldRef.current?.focus();
  }, [onList]);

  useEffect(() => onTitle(scanTitle), [onTitle, scanTitle]);

  useEffect(() => {
    if (!open) closing();
  }, [open]);

  // A step whose row went goes back; a held scan lives only on its step.
  useEffect(() => leave(), [gone, left, heldKey, onHeld]);

  // Only the icons shown: the offers, the rows and the open step.
  useIngredientIcons(
    adding.askedIcons(
      offers.map((offer) => offer.ingredientId),
      shown,
      scanStep
    )
  );
  /** A row's step or a tile food's, which goes back to where it was opened. */
  const openStep = (from: ToAddRow | ToAddFood, detail: string | undefined, back: BackTo) => {
    const opened = adding.openStep(from);

    if (!opened) return;
    onStep("scan" in opened ? { scan: opened.scan, back } : { ...opened.step, detail, back });
  };

  // A pick empties a typed field, which takes the pressed tile with it.
  const toggle = (food: ToAddFood) => {
    adding.toggle(food);
    if (!blank) fieldRef.current?.focus();
  };
  const listen = () => {
    setTold("");
    listening.start();
    onStep("speaking");
  };
  const add = () => {
    const more = listening.stop();
    const saved = adding.add(matches);

    if (!saved) return;
    // What is still being read keeps the panel open: its rows follow, for another Save.
    if (more) {
      savedAtRef.current = step;

      return listening.saved();
    }
    // Rows or a text that can't be added stay, for the member to finish.
    if (saved.left) {
      if (step === null) fieldRef.current?.focus();
    } else closeSaved();
  };
  const isAdded = (food: ToAddFood) => list.rowOf(food) !== undefined;
  const toAddList = (from: BackTo) => {
    // The listening view shows what is still out among its words.
    const parts = listening.phrases.filter(
      ({ unread, busy }) => unread !== null || (busy && from !== "speaking")
    );

    const unreadPhoto = from === "scanner" ? null : photos.unread;

    return (
      <ToAddList
        markNew={from === "speaking"}
        photos={from === "scanner" && photos.shown ? photos : null}
        iconOf={adding.iconOf}
        packs={list.packs}
        rows={list.rows}
        onOpen={(row) => openStep(row, undefined, from)}
        onRemove={(row) => {
          list.remove(row.key);
          if (from === null) fieldRef.current?.focus();
        }}
      >
        {parts.length > 0 || unreadPhoto ? (
          <>
            <UnreadRows offline={isOffline} phrases={parts} onTryAgain={listening.tryAgain} />
            {unreadPhoto ? (
              <UnreadPhotoRow
                photo={unreadPhoto}
                onOpen={() => {
                  photos.show(unreadPhoto.id);
                  onStep("scanner");
                }}
              />
            ) : null}
          </>
        ) : null}
      </ToAddList>
    );
  };
  const hasCamera = scanKind === "scan" || scanKind === "scanOrPhoto";
  const canPhoto = scanKind === "scanOrPhoto" || scanKind === "pickOrTakePhoto";
  const lastPhoto = photos.photos.at(-1);
  const saves = step === "scanner" || step === "speaking";
  const footer = (
    <Panel.Footer>
      <ActionButtonGroup
        start={
          step === "scanner" ? (
            <UiSwitch
              data-testid="pantry-add-multiple"
              isSelected={another}
              onValueChange={setAnother}
            >
              <AddMultipleLabel />
            </UiSwitch>
          ) : undefined
        }
      >
        <ActionButton
          action={saves ? "save" : "add"}
          data-testid="add-pantry-ingredient"
          isDisabled={!adding.canAdd}
          onPress={add}
        >
          {saves ? tActions("save") : t("add")}
        </ActionButton>
      </ActionButtonGroup>
    </Panel.Footer>
  );

  const view = (): ReactNode => {
    if (left) return null;
    // A row's step or a scan's, which Done leaves for the list or for where the scan came from.
    const entry = shown?.row
      ? { step: shown, key: shown.row.key, after: back, change: { ...shown, changing: true } }
      : scanAt && scanStep && !scanStep.scan.looking
        ? {
            step: scanStep,
            key: `${scanStep.row.key}:${scanStep.food === null}`,
            after: back,
            change: { ...scanAt, changing: true },
          }
        : null;

    if (entry) {
      return (
        <RowEntryStep
          key={entry.key}
          detail={shown?.detail}
          items={items}
          step={entry.step}
          onChange={() => onStep(entry.change)}
          onDone={(stock, food) => {
            const done = adding.finish(entry.step, stock, food);

            if (done) onStep(entry.after);

            return done;
          }}
        />
      );
    }
    if (shown) {
      return (
        <EntryStep
          detail={shown.detail}
          step={shown}
          onDone={(stock) => {
            if (adding.finish(shown, stock)) onStep(null);
          }}
        />
      );
    }
    if (gone) return null;
    if (scanStep) return <LookingStep code={scanStep.scan.code} />;
    if (step === "speaking") {
      return (
        <>
          <ListeningView
            listening={listening}
            noFoodsLine={t("noFoods")}
            offline={isOffline}
            rows={list.rows}
            spoken={spoken}
            onStart={listen}
          >
            {toAddList("speaking")}
          </ListeningView>
          {footer}
        </>
      );
    }
    if (step === "scanner") {
      return (
        <>
          <Panel.Body sections data-testid="pantry-scanner">
            {photos.shown ? (
              <PhotoStage
                offline={isOffline}
                photos={photos}
                rows={list.rows}
                onCamera={hasCamera ? toCamera : null}
                onCancel={() => {
                  toCamera();
                  if (!hasCamera) onStep(null);
                }}
                onPick={pickPhoto}
              />
            ) : (
              <Viewfinder
                active={open}
                offline={isOffline}
                photos={
                  canPhoto
                    ? {
                        last: lastPhoto
                          ? { photo: lastPhoto, onShow: () => photos.show(lastPhoto.id) }
                          : null,
                        onTake: (video) => photos.read(framePhoto(video)),
                        onPick: pickPhoto,
                      }
                    : null
                }
                onScan={(texts) => {
                  const { held } = adding.scanned(texts, another);

                  if (held) onStep({ scan: held, back: null });
                }}
              />
            )}
            {toAddList("scanner")}
            <OpenFoodFactsCredit />
          </Panel.Body>
          {footer}
        </>
      );
    }

    return (
      <>
        <Panel.Body sections data-testid="add-to-pantry-panel">
          <div className="flex flex-col gap-2">
            <div className="flex items-center gap-2">
              <PantryField
                className="min-w-0 flex-1"
                data-testid="pantry-name"
                fieldRef={fieldRef}
                value={field.draft}
                onChange={field.setDraft}
                onEnter={add}
              />
              {scanKind ? (
                <ScanButton
                  // The photos there are open offline too.
                  disabled={isOffline && !lastPhoto}
                  kind={scanKind}
                  onPress={() => {
                    if (hasCamera && !isOffline) {
                      // A photo without finds is still to be seen; one that was read made way.
                      if (!photos.unread) toCamera();
                    } else {
                      // Else the photos are what it opens, and pick another there.
                      if (!lastPhoto) return pickPhoto();
                      if (!photos.shown) photos.show(lastPhoto.id);
                    }
                    onStep("scanner");
                  }}
                />
              ) : null}
              {canSpeak ? <SpeakButton offline={isOffline} onPress={listen} /> : null}
            </div>
            {isOffline && (scanKind || canSpeak) ? (
              <NeedsConnection className="ps-1">
                {t(needsConnection(scanKind, canSpeak))}
              </NeedsConnection>
            ) : null}
          </div>

          {blank ? (
            <>
              {toAddList(null)}
              <FromYourRecipes
                inPanel
                isAdded={isAdded}
                items={items}
                onOpen={(food) => openStep(food, t("fromYourRecipes"), null)}
                onToggle={toggle}
              />
            </>
          ) : (
            <>
              <OfferTiles
                isAdded={isAdded}
                offers={offers}
                onOpen={(food, stepDetail) => openStep(food, stepDetail, null)}
                onToggle={toggle}
              />
              <StockFields
                amount={field.amount}
                expiryDate={field.expiryDate}
                unit={field.unit}
                onChange={field.setStock}
              />
              {toAddList(null)}
            </>
          )}
        </Panel.Body>
        {footer}
      </>
    );
  };

  // Live regions over every step, so each scan's and talk's result is said once wherever it lands.
  return (
    <>
      <ScanResults results={adding.scanResults} />
      <p aria-live="polite" className="sr-only" data-testid="talk-told">
        {told}
      </p>
      <PhotoResult photo={photos.unread ?? photos.shown} />
      <input
        ref={pickerRef}
        accept="image/*"
        className="hidden"
        data-testid="photo-file"
        type="file"
        onChange={(event) => {
          const file = event.target.files?.[0];

          event.target.value = "";
          if (!file) return;
          photos.read(pickedPhoto(file));
          onStep("scanner");
        }}
      />
      {view()}
    </>
  );
}

/** Each scan's result, said once to a screen reader: its food, or "Which food is this?". */
function ScanResults({ results }: { results: readonly PantryScanResult[] }) {
  const t = useTranslations("groceries.pantry");

  return (
    <div aria-live="polite" className="sr-only">
      {results.map(({ key, name }) => (
        <p key={key}>{name ?? t("whichFood")}</p>
      ))}
    </div>
  );
}

function AddMultipleLabel() {
  const t = useTranslations("groceries.panel");

  return <span className="text-sm">{t("addMultiple")}</span>;
}
