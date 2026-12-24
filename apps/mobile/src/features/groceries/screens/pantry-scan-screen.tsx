import type { BarcodeScanningResult } from "expo-camera";
import React, { useEffect, useRef, useState } from "react";
import { AppState, ScrollView, StyleSheet, Text, View } from "react-native";
import Animated from "react-native-reanimated";
import { Card, CardRow } from "@/components/card";
import { GlassCloseButton, GlassIconButton, GlassSurface } from "@/components/glass";
import { OnSheet } from "@/components/on-sheet";
import { PillButton } from "@/components/pill-button";
import { Switch } from "@/components/switch";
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

import { OpenFoodFactsCredit, ScanNeedsConnection } from "../components/scan-parts";
import { SettingsRefusal } from "../components/settings-refusal";
import { ToAddList } from "../components/to-add-list";
import { useScanCamera } from "../hooks/use-scan-camera";
import { useScanFrame } from "../hooks/use-scan-frame";
import { pantryEntry, usePantryAddSheet } from "../utils/pantry-add-requests";

/** The packs a grocery carries: EAN and UPC, nothing else. */
const BARCODE_TYPES = ["ean13", "ean8", "upc_a", "upc_e"] as const;
/** The share of the screen the "to add" panel takes, under the viewfinder. */
const PANEL_SHARE = 0.5;
const PANEL_GAP = 8;

type Leaving = "no" | "closing" | "stepping" | "stepped" | "opening" | "opened";

/** Scanning packs over the Add sheet: the camera, and under it the sheet's own "to add" list. With
 * "Add multiple" off the first pack leaves for its entry step; Save is the sheet's Add. */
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
  const [torch, setTorch] = useState(false);
  const { height, sideBar, sideBarClose, unfolded, centredColumnSide } = useWindowLayout();
  const { top, bottom } = useWindowInsets();
  // How the scanner leaves: closing, a held scan's step over it, after which it goes too, or a
  // row's step, after which it scans again. The ref answers a code read before the next render.
  const [leaving, setLeaving] = useState<Leaving>("no");
  const leavingRef = useRef(leaving);
  const leave = (how: Leaving) => {
    leavingRef.current = how;
    setLeaving(how);
  };
  // expo-camera stops asynchronously, so a code can still come once the app has left the front.
  const taking = () => leavingRef.current === "no" && AppState.currentState === "active";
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
    leavingRef.current = leaving;
    if (leaving === "stepped" && focused) router.back();
  }, [leaving, focused, router]);

  if (leaving === "stepping" && !focused) setLeaving("stepped");
  if (leaving === "opening" && !focused) setLeaving("opened");
  if (leaving === "opened" && focused) setLeaving("no");

  const active = focused && leaving === "no" && !isOffline && camera === "granted" && speechOff;
  const frame = useScanFrame(active);

  if (!actions) return <View className="flex-1 bg-black" />;
  const panelHeight = height * PANEL_SHARE;
  const panelBottom = Math.max(bottom, PANEL_GAP);
  const cameraHeight = height - panelHeight - panelBottom - PANEL_GAP;
  const sides = unfolded
    ? { left: centredColumnSide ?? PANEL_GAP, right: (centredColumnSide ?? 0) + sideBar }
    : { left: PANEL_GAP, right: PANEL_GAP + sideBar };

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
    leave("stepping");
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
        {camera === "granted" ? (
          <CameraView
            active={active}
            barcodeScannerSettings={{ barcodeTypes: [...BARCODE_TYPES] }}
            enableTorch={torch && active}
            style={StyleSheet.absoluteFill}
            onBarcodeScanned={active ? scanned : undefined}
            onMountError={fail}
          />
        ) : null}
        {isOffline ? (
          <ScanNeedsConnection light />
        ) : camera === "refused" ? (
          <SettingsRefusal light line={text("cameraOff")} testID="pantry-camera" />
        ) : camera === "failed" ? (
          <Text
            className="text-center text-base text-white"
            maxFontSizeMultiplier={DISPLAY_TEXT_SCALE}
            testID="pantry-camera-problem"
          >
            {text("cameraUnavailable")}
          </Text>
        ) : camera === "granted" ? (
          // The frame's start: it is drawn over the viewfinder, free to move to a code.
          <View
            className="aspect-[2/1] max-h-1/2 w-3/4"
            onLayout={(event) => frame.slotLaidOut(event.nativeEvent.layout)}
          >
            <View className="absolute inset-x-0 top-full items-center pt-6">
              <Text
                className="rounded-full bg-black/60 px-3 py-1 text-sm font-medium text-white"
                maxFontSizeMultiplier={DISPLAY_TEXT_SCALE}
              >
                {text("pointAtBarcode")}
              </Text>
            </View>
          </View>
        ) : null}
        {camera === "granted" && !isOffline ? (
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
      </View>
      {camera === "granted" && !isOffline ? (
        <View className="absolute" style={sideBarClose ?? { top: top + 12, right: 20 + sideBar }}>
          <GlassIconButton
            color="accent-foreground"
            label={text("torch")}
            selected={torch}
            symbol={torch ? "flashlight.on.fill" : "flashlight.off.fill"}
            testID="pantry-scan-torch"
            onPress={() => setTorch(!torch)}
          />
        </View>
      ) : null}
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
                leave("closing");
                router.back();
              }}
            />
            <View className="min-w-0 flex-1 items-center">
              <Text
                accessibilityRole="header"
                className="text-foreground text-base font-semibold"
                maxFontSizeMultiplier={DISPLAY_TEXT_SCALE}
              >
                {text(rows.length > 0 ? "toAdd" : "scanBarcodes")}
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
                  leave("closing");
                  router.dismiss(2);
                })
              }
            />
          </View>
          <ScrollView
            className="flex-1"
            contentContainerClassName="gap-3 px-4 pt-1 pb-4"
            showsVerticalScrollIndicator={false}
          >
            <ToAddList
              heading={false}
              iconOf={actions.iconOf}
              packs={packs}
              rows={rows}
              onOpen={(row) => {
                // Scanning goes on where the step didn't open.
                if (actions.openRow(row)) leave("opening");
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
          </ScrollView>
        </OnSheet>
      </View>
    </View>
  );
}
