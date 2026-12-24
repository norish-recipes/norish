import type { BarcodeScanningResult } from "expo-camera";
import type { ScrollViewInstance, ViewInstance } from "react-native";
import React, { useEffect, useEffectEvent, useRef, useState } from "react";
import { AppState, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import Animated from "react-native-reanimated";
import { Card, CardRow } from "@/components/card";
import { GlassCloseButton, GlassIconButton, GlassSurface } from "@/components/glass";
import { OnSheet } from "@/components/on-sheet";
import { PillButton } from "@/components/pill-button";
import { Switch } from "@/components/switch";
import { usePhotoPicker } from "@/hooks/use-photo-picker";
import { lightImpact } from "@/lib/haptics";
import { speechEnded } from "@/lib/speech";
import { useHideTabBar } from "@/lib/tab-bar-visibility";
import { TAB_ROUTES } from "@/lib/tab-routes";
import { DISPLAY_TEXT_SCALE } from "@/lib/text-scale";
import { FullScreenWindow, useWindowInsets, useWindowLayout } from "@/lib/window-layout";
import { CameraView } from "expo-camera";
import { useIsFocused, useNavigation, useRouter } from "expo-router";
import { useIntl } from "react-intl";

import { useConnectivity } from "@norish/shared-react/offline/react";
import { usePermissions } from "@norish/shared-react/reader";
import { errorKind } from "@norish/shared/lib/error-kind";
import { createClientLogger } from "@norish/shared/lib/logger";

import { PhotoStage, PhotoThumb } from "../components/photo-stage";
import { OpenFoodFactsCredit, ScanNeedsConnection } from "../components/scan-parts";
import { SettingsRefusal } from "../components/settings-refusal";
import { ToAddList } from "../components/to-add-list";
import { useScanCamera } from "../hooks/use-scan-camera";
import { useScanFrame } from "../hooks/use-scan-frame";
import { deletePhoto, smallPhoto } from "../utils/grocery-photo";
import { pantryEntry, usePantryAddSheet } from "../utils/pantry-add-requests";

const log = createClientLogger("grocery-photo");

/** The packs a grocery carries: EAN and UPC, nothing else. */
const BARCODE_TYPES = ["ean13", "ean8", "upc_a", "upc_e"] as const;
/** The share of the screen the "to add" panel takes, under the viewfinder. */
const PANEL_SHARE = 0.5;
const PANEL_GAP = 8;

type Busy =
  "no" | "capturing" | "picking" | "closing" | "stepping" | "stepped" | "opening" | "opened";

/** The camera or a photo over the Add sheet's own "to add" list. With "Add multiple" off the first
 * pack leaves for its entry step; Save is the sheet's Add. */
export function PantryScanScreen() {
  return (
    <FullScreenWindow>
      <Scanner />
    </FullScreenWindow>
  );
}

function Scanner() {
  const intl = useIntl();
  const router = useRouter();
  const navigation = useNavigation();
  const actions = usePantryAddSheet((state) => state.actions);
  const rows = usePantryAddSheet((state) => state.rows);
  const packs = usePantryAddSheet((state) => state.packs);
  const canAdd = usePantryAddSheet((state) => state.canAdd);
  const [another, setAnother] = useState(false);
  const focused = useIsFocused();
  const { isOffline } = useConnectivity();
  const { state: camera, fail } = useScanCamera(focused);
  const canPhoto = usePermissions((permissions) => permissions.canReadPhotos);
  const photos = usePantryAddSheet((state) => state.photos);
  const { pick } = usePhotoPicker();
  const cameraRef = useRef<CameraView>(null);
  const listRef = useRef<ScrollViewInstance>(null);
  const contentRef = useRef<ViewInstance>(null);
  const rowsRef = useRef(new Map<string, ViewInstance>());
  const [torch, setTorch] = useState(false);
  const { width, height, sideBar, unfolded, centredColumnSide } = useWindowLayout();
  const { top, bottom } = useWindowInsets();
  // What keeps codes from being read; the scanner goes after a held scan's step ("stepped"), not
  // after a row's ("opened"). The ref answers a code read before the next render.
  const [busyShown, setBusyShown] = useState<Busy>("no");
  const busyRef = useRef(busyShown);
  const setBusy = (how: Busy) => {
    busyRef.current = how;
    setBusyShown(how);
  };
  // expo-camera stops asynchronously, so a code can still come once the app has left the front.
  const taking = () => busyRef.current === "no" && AppState.currentState === "active";
  const gone = actions === null;
  // The microphone is the recogniser's until its session has ended.
  const [speechOff, setSpeechOff] = useState(false);

  useEffect(() => {
    let current = true;

    void speechEnded().then(() => current && setSpeechOff(true));

    return () => {
      current = false;
    };
  }, []);
  const text = (id: string) => intl.formatMessage({ id: `groceries.pantry.${id}` });

  useHideTabBar();
  // A relaunch restores the route without its Add sheet.
  useEffect(() => {
    if (gone) router.back();
  }, [gone, router]);
  useEffect(() => {
    busyRef.current = busyShown;
    if (busyShown === "stepped" && focused) router.back();
  }, [busyShown, focused, router]);

  if (busyShown === "stepping" && !focused) setBusyShown("stepped");
  if (busyShown === "opening" && !focused) setBusyShown("opened");
  if (busyShown === "opened" && focused) setBusyShown("no");

  const shown = photos?.shown ?? null;
  const shownId = shown?.id;
  const lastPhoto = photos?.photos.at(-1);
  const noCamera = camera === "refused" || camera === "failed";
  const usable = camera === "granted" && !isOffline && !shown;
  // expo-camera is ready once for each view, and says nothing of a session started again: so each
  // return to the camera draws a new one.
  const drawn = usable && speechOff && busyShown !== "picking";
  const [ready, setReady] = useState(false);

  if (ready && !drawn) setReady(false);
  // expo-camera sets the torch only before it starts, so each view starts without.
  if (torch && !drawn) setTorch(false);
  // A capture goes with its view: it may never answer.
  if (busyShown === "capturing" && !drawn) setBusyShown("no");
  // On while it takes a photo, though no code is read then.
  const active = focused && (busyShown === "no" || busyShown === "capturing") && drawn;
  const canTake = active && ready && busyShown !== "capturing";
  const frame = useScanFrame(active);
  // A photo picked is on screen, a moment after it came: until then no code is read, as one still
  // in view would count again or open its step over the photo.
  const landed = useEffectEvent(() => {
    if (busyRef.current === "picking") setBusy("no");
  });

  useEffect(() => {
    if (shownId) landed();
  }, [shownId]);
  // Where nothing can be scanned or taken, the photos there are show instead.
  const showLast = useEffectEvent(() => lastPhoto && photos?.show(lastPhoto.id));
  const lastId = lastPhoto?.id;

  useEffect(() => {
    if ((noCamera || isOffline) && !shownId && lastId) showLast();
  }, [noCamera, isOffline, shownId, lastId]);

  if (!actions || !photos) return <View className="flex-1 bg-black" />;
  const panelHeight = height * PANEL_SHARE;
  const panelBottom = Math.max(bottom, PANEL_GAP);
  const cameraHeight = height - panelHeight - panelBottom - PANEL_GAP;
  const takePhoto = async () => {
    if (!taking()) return;
    setBusy("capturing");
    const view = cameraRef.current;
    const taken = await view?.takePictureAsync().catch((error: unknown) => {
      log.warn({ kind: errorKind(error) }, "The camera gave no picture");
    });
    const uri = taken?.uri;
    const now = usePantryAddSheet.getState().photos;

    // Closed, or the camera taken away meanwhile: the photo is let go of.
    if (!now || busyRef.current === "closing" || cameraRef.current !== view) {
      if (uri) deletePhoto(uri);

      return;
    }
    // The camera is there to press again.
    if (!uri) return void (busyRef.current === "capturing" && setBusy("no"));
    now.read(smallPhoto(uri));
  };
  const pickPhoto = async () => {
    if (busyRef.current !== "no") return;
    setBusy("picking");
    let picked = false;

    try {
      await pick("library", { mediaTypes: ["images"] }, ([asset]) => {
        const now = usePantryAddSheet.getState().photos;

        if (!asset) return;
        if (now) picked = now.read(smallPhoto(asset.uri));
        else deletePhoto(asset.uri);
      });
    } catch (error) {
      log.warn({ kind: errorKind(error) }, "No photo could be picked");
    }
    if (!picked) setBusy("no");
  };
  const rowRef = (key: string) => (row: ViewInstance | null) => {
    if (row) rowsRef.current.set(key, row);
    else rowsRef.current.delete(key);
  };
  /** Lights a find from its box, its row in the middle of the list where it fits. */
  const lightFind = (key: string) => {
    photos.light(key);
    const content = contentRef.current;

    if (!content) return;
    rowsRef.current.get(key)?.measureLayout(content, (_x, y, _width, rowHeight) => {
      content.measure((_cx, _cy, _cw, contentHeight) =>
        listRef.current?.measure((_lx, _ly, _lw, listHeight) => {
          const end = Math.max(0, contentHeight - listHeight);
          const middle = y - (listHeight - rowHeight) / 2;

          listRef.current?.scrollTo({ y: Math.min(end, Math.max(0, middle)), animated: true });
        })
      );
    });
  };
  const sides = unfolded
    ? { left: centredColumnSide ?? PANEL_GAP, right: (centredColumnSide ?? 0) + sideBar }
    : { left: PANEL_GAP, right: PANEL_GAP + sideBar };

  const pickInstead = canPhoto ? (
    <PillButton
      centred
      icon="image-outline"
      label={text("pickPhoto")}
      testID="pantry-pick-instead"
      onPress={() => void pickPhoto()}
    />
  ) : null;

  const scanned = (result: BarcodeScanningResult) => {
    if (!taking()) return;
    const { held, counted } = actions.scanned([result.data], another);

    if (counted > 0) lightImpact();
    frame.seen(result);
    if (!held) return;
    // Scanning goes on where the step didn't open, without the scan it held.
    if (!pantryEntry.request({ scan: held })) {
      actions.drop();

      return;
    }
    setBusy("stepping");
    router.push(TAB_ROUTES.groceries.pantryEntry);
  };

  return (
    <View className="bg-background flex-1" testID="pantry-scanner">
      {/* Black up to the screen's side, also beside the camera; the panel's glass is over the page. */}
      <View className="absolute inset-x-0 top-0 bg-black" style={{ height: cameraHeight }} />
      {/* The camera ends above the panel: iOS finds these codes only around the picture's centre,
          so that centre is the start frame's. */}
      <View
        className="absolute items-center justify-center overflow-hidden px-8"
        style={{ top: 0, left: 0, right: sideBar, height: cameraHeight }}
        testID="pantry-viewfinder"
        onLayout={(event) => frame.areaLaidOut(event.nativeEvent.layout)}
      >
        {drawn ? (
          <CameraView
            ref={cameraRef}
            active={active}
            barcodeScannerSettings={{ barcodeTypes: [...BARCODE_TYPES] }}
            enableTorch={torch && active}
            style={StyleSheet.absoluteFill}
            onBarcodeScanned={active ? scanned : undefined}
            onCameraReady={() => setReady(true)}
            onMountError={fail}
          />
        ) : null}
        {shown ? (
          <View className="absolute" style={{ top, left: 0 }}>
            <PhotoStage
              height={cameraHeight - top}
              offline={isOffline}
              photos={photos}
              picking={busyShown === "picking"}
              rows={rows}
              width={width - sideBar}
              onCamera={noCamera ? null : photos.toCamera}
              onLight={lightFind}
              onPick={() => void pickPhoto()}
            />
          </View>
        ) : isOffline ? (
          <ScanNeedsConnection light photos={canPhoto} />
        ) : camera === "refused" ? (
          <View className="gap-3">
            <SettingsRefusal light line={text("cameraOff")} testID="pantry-camera" />
            {pickInstead}
          </View>
        ) : camera === "failed" ? (
          <View className="gap-3">
            <Text
              className="text-center text-base text-white"
              maxFontSizeMultiplier={DISPLAY_TEXT_SCALE}
              testID="pantry-camera-problem"
            >
              {text("cameraUnavailable")}
            </Text>
            {pickInstead}
          </View>
        ) : camera === "granted" ? (
          // The frame's start: it is drawn over the viewfinder, free to move to a code.
          <View
            className="aspect-[2/1] max-h-1/2 w-3/4"
            onLayout={(event) => frame.slotLaidOut(event.nativeEvent.layout)}
          />
        ) : null}
        {usable ? (
          <Animated.View className="absolute" pointerEvents="none" style={frame.frameStyle}>
            <Animated.View
              className="absolute inset-0 justify-center rounded-2xl border-2 border-white/80"
              style={frame.startStyle}
            >
              <View className="bg-success h-0.5" />
            </Animated.View>
            <Animated.View
              className="border-success absolute inset-0 rounded-2xl border-[3px]"
              style={frame.codeStyle}
              testID="pantry-scan-frame"
            />
          </Animated.View>
        ) : null}
        {usable ? (
          <>
            <View className="absolute inset-x-5 items-center" style={{ top: top + 8 }}>
              <Text
                className="overflow-hidden rounded-full bg-black/60 px-3 py-1 text-center text-sm font-medium text-white"
                maxFontSizeMultiplier={DISPLAY_TEXT_SCALE}
              >
                {text(canPhoto ? "pointOrTakePhoto" : "pointAtBarcode")}
              </Text>
            </View>
            <View className="absolute inset-x-5 bottom-3 flex-row items-center">
              <View className="flex-1 flex-row items-center gap-3">
                {canPhoto ? (
                  <GlassIconButton
                    color="accent-foreground"
                    label={text("pickPhoto")}
                    symbol="photo"
                    testID="pantry-pick-photo"
                    onPress={() => void pickPhoto()}
                  />
                ) : null}
                {lastPhoto ? (
                  <PhotoThumb
                    label={text("showPhoto")}
                    photo={lastPhoto}
                    onPress={() => photos.show(lastPhoto.id)}
                  />
                ) : null}
              </View>
              {canPhoto ? (
                <Pressable
                  accessibilityLabel={text("takePhoto")}
                  accessibilityRole="button"
                  accessibilityState={{ disabled: !canTake }}
                  className={`size-16 rounded-full border-4 border-white p-1 ${busyShown === "capturing" ? "opacity-50" : ""}`}
                  disabled={!canTake}
                  testID="pantry-shutter"
                  onPress={() => void takePhoto()}
                >
                  <View className="flex-1 rounded-full bg-white" />
                </Pressable>
              ) : null}
              <View className="flex-1 items-end">
                <GlassIconButton
                  color="accent-foreground"
                  label={text("torch")}
                  selected={torch}
                  symbol={torch ? "flashlight.on.fill" : "flashlight.off.fill"}
                  testID="pantry-scan-torch"
                  onPress={() => setTorch(!torch)}
                />
              </View>
            </View>
          </>
        ) : null}
      </View>
      <View
        className="absolute overflow-hidden rounded-[34px]"
        style={{
          ...sides,
          bottom: panelBottom,
          height: panelHeight,
          borderCurve: "continuous",
        }}
        testID="pantry-scan-panel"
      >
        <GlassSurface radius={34} />
        <OnSheet value>
          <View className="flex-row items-center gap-3 px-4 pt-4 pb-2">
            <GlassCloseButton
              testID="pantry-scan-close"
              onPress={() => {
                setBusy("closing");
                router.back();
              }}
            />
            <View className="min-w-0 flex-1 items-center">
              <Text
                accessibilityRole="header"
                className="text-foreground text-base font-semibold"
                maxFontSizeMultiplier={DISPLAY_TEXT_SCALE}
              >
                {text(rows.length > 0 ? "toAdd" : canPhoto ? "scanOrPhoto" : "scanBarcodes")}
              </Text>
              {packs > 0 ? (
                <Text
                  className="text-muted text-sm"
                  maxFontSizeMultiplier={DISPLAY_TEXT_SCALE}
                  testID="pantry-scanned-packs"
                >
                  {intl.formatMessage({ id: "groceries.pantry.packs" }, { count: packs })}
                </Text>
              ) : null}
            </View>
            <PillButton
              disabled={!canAdd}
              label={intl.formatMessage({ id: "common.actions.save" })}
              testID="pantry-scan-save"
              tone="accent"
              onPress={() =>
                actions.save(() => {
                  if (!navigation.isFocused()) return;
                  setBusy("closing");
                  router.dismiss(2);
                })
              }
            />
          </View>
          <ScrollView ref={listRef} className="flex-1" showsVerticalScrollIndicator={false}>
            <View ref={contentRef} className="gap-3 px-4 pt-1 pb-4" collapsable={false}>
              <ToAddList
                heading={false}
                iconOf={actions.iconOf}
                packs={packs}
                photos={shown ? { ...photos, rowRef } : undefined}
                rows={rows}
                onOpen={(row) => {
                  // Scanning goes on where the step didn't open.
                  if (actions.openRow(row)) setBusy("opening");
                }}
                onRemove={(row) => actions.remove(row.key)}
              />
              <Card>
                <CardRow first label={intl.formatMessage({ id: "groceries.panel.addMultiple" })}>
                  <Switch
                    accessibilityLabel={intl.formatMessage({ id: "groceries.panel.addMultiple" })}
                    isSelected={another}
                    testID="pantry-scan-multiple"
                    onSelectedChange={setAnother}
                  />
                </CardRow>
              </Card>
              <OpenFoodFactsCredit />
            </View>
          </ScrollView>
        </OnSheet>
      </View>
    </View>
  );
}
