import type { BarcodeScanningResult } from "expo-camera";
import React, { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { AppState, Linking, ScrollView, StyleSheet, Text, View } from "react-native";
import { Card, CardRow } from "@/components/card";
import { GlassCloseButton, GlassIconButton, GlassSurface } from "@/components/glass";
import { OnSheet } from "@/components/on-sheet";
import { PillButton } from "@/components/pill-button";
import { Switch } from "@/components/switch";
import { lightImpact } from "@/lib/haptics";
import { useHideTabBar } from "@/lib/tab-bar-visibility";
import { TAB_ROUTES } from "@/lib/tab-routes";
import { DISPLAY_TEXT_SCALE } from "@/lib/text-scale";
import { FullScreenWindow, useWindowInsets, useWindowLayout } from "@/lib/window-layout";
import { CameraView, useCameraPermissions } from "expo-camera";
import { useIsFocused, useRouter } from "expo-router";
import { useIntl } from "react-intl";

import { useConnectivity } from "@norish/shared-react/offline/react";

import { OpenFoodFactsCredit, ScanNeedsConnection } from "../components/scan-parts";
import { ToAddList } from "../components/to-add-list";
import { pantryEntry, usePantryAddSheet } from "../utils/pantry-add-requests";

/** The packs a grocery carries: EAN and UPC, nothing else. */
const BARCODE_TYPES = ["ean13", "ean8", "upc_a", "upc_e"] as const;
/** The share of the screen the "to add" panel takes, under the viewfinder. */
const PANEL_SHARE = 0.5;
const PANEL_GAP = 8;

const subscribeAppState = (listener: () => void) => {
  const subscription = AppState.addEventListener("change", listener);

  return () => subscription.remove();
};

/** The camera's state: checking, none on this device (a simulator), being asked for, refused, or
 * granted. Not asked yet, it asks as the scanner opens. */
function useScanCamera() {
  const [available, setAvailable] = useState<boolean | null>(null);
  const [permission, ask] = useCameraPermissions();

  useEffect(() => {
    void CameraView.isAvailableAsync().then(setAvailable, () => setAvailable(false));
  }, []);
  useEffect(() => {
    if (available && permission && !permission.granted && permission.canAskAgain) void ask();
  }, [available, permission, ask]);

  if (available === false) return "none";
  if (available === null || !permission) return "checking";
  if (permission.granted) return "granted";

  return permission.canAskAgain ? "asking" : "refused";
}

/** Scanning packs over the Add sheet: the camera, and under it the sheet's own "to add" list. With
 * "Add another" off the first pack leaves for its entry step; Save is the sheet's Add. */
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
  const sheet = usePantryAddSheet();
  const focused = useIsFocused();
  const appActive = useSyncExternalStore(
    subscribeAppState,
    () => AppState.currentState === "active"
  );
  const { isOffline } = useConnectivity();
  const camera = useScanCamera();
  const [torch, setTorch] = useState(false);
  const { height, sideBar, sideBarClose, unfolded, centredColumnSide } = useWindowLayout();
  const { top, bottom } = useWindowInsets();
  // Set by the scan that leaves, so a code read in the moment before the camera stops is not taken.
  const leavingRef = useRef(false);
  // A held scan's step stands over the scanner; once it has come and gone, the scanner goes too.
  const [leaving, setLeaving] = useState<"no" | "stepping" | "stepped">("no");
  const gone = sheet === null;
  const text = (id: string) => intl.formatMessage({ id: `groceries.pantry.${id}` });

  useHideTabBar();
  // A relaunch restores the route without its Add sheet.
  useEffect(() => {
    if (gone) router.back();
  }, [gone, router]);
  useEffect(() => {
    if (leaving === "stepped" && focused) router.back();
  }, [leaving, focused, router]);

  if (leaving === "stepping" && !focused) setLeaving("stepped");

  if (!sheet) return <View className="flex-1 bg-black" />;
  const { adding, another, setAnother, save, openRow } = sheet;
  const { list } = adding;
  const active = focused && leaving === "no" && appActive && !isOffline && camera === "granted";
  const panelHeight = height * PANEL_SHARE;
  const sides = unfolded
    ? { left: centredColumnSide ?? PANEL_GAP, right: (centredColumnSide ?? 0) + sideBar }
    : { left: PANEL_GAP, right: PANEL_GAP + sideBar };

  const scanned = ({ data }: BarcodeScanningResult) => {
    if (leavingRef.current) return;
    const { held, counted } = adding.scanned([data], another);

    if (counted > 0) lightImpact();
    if (!held) return;
    leavingRef.current = true;
    setLeaving("stepping");
    if (pantryEntry.request({ scan: held })) router.push(TAB_ROUTES.groceries.pantryEntry);
  };
  const problem =
    camera === "none" ? text("cameraUnavailable") : camera === "refused" ? text("cameraOff") : null;

  return (
    <View className="flex-1 bg-black" testID="pantry-scanner">
      {camera === "granted" ? (
        <CameraView
          active={active}
          barcodeScannerSettings={{ barcodeTypes: [...BARCODE_TYPES] }}
          enableTorch={torch && active}
          style={StyleSheet.absoluteFill}
          onBarcodeScanned={active ? scanned : undefined}
        />
      ) : null}
      {/* The viewfinder: what is above the panel. */}
      <View
        className="absolute items-center justify-center gap-6 px-8"
        style={{ top, left: 0, right: sideBar, height: height - panelHeight - top - PANEL_GAP }}
      >
        {isOffline ? (
          <ScanNeedsConnection light />
        ) : problem ? (
          <View className="items-center gap-4" testID="pantry-camera-problem">
            <Text
              className="text-center text-base text-white"
              maxFontSizeMultiplier={DISPLAY_TEXT_SCALE}
            >
              {problem}
            </Text>
            {camera === "refused" ? (
              <PillButton
                centred
                label={intl.formatMessage({ id: "common.photos.openSettings" })}
                testID="pantry-camera-settings"
                onPress={() => void Linking.openSettings()}
              />
            ) : null}
          </View>
        ) : camera === "granted" ? (
          <>
            <View className="aspect-[2/1] w-3/4 justify-center rounded-2xl border-2 border-white/80">
              <View className="bg-success h-0.5" />
            </View>
            <Text
              className="rounded-full bg-black/60 px-3 py-1 text-sm font-medium text-white"
              maxFontSizeMultiplier={DISPLAY_TEXT_SCALE}
            >
              {text("pointAtBarcode")}
            </Text>
          </>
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
          bottom: Math.max(bottom, PANEL_GAP),
          height: panelHeight,
          borderCurve: "continuous",
        }}
        testID="pantry-scan-panel"
      >
        <GlassSurface radius={34} />
        <OnSheet value>
          <View className="flex-row items-center gap-3 px-4 pt-4 pb-2">
            <GlassCloseButton testID="pantry-scan-close" onPress={() => router.back()} />
            <View className="min-w-0 flex-1 items-center">
              <Text
                accessibilityRole="header"
                className="text-foreground text-base font-semibold"
                maxFontSizeMultiplier={DISPLAY_TEXT_SCALE}
              >
                {text(list.rows.length > 0 ? "toAdd" : "scanBarcodes")}
              </Text>
              {list.packs > 0 ? (
                <Text
                  className="text-muted text-sm"
                  maxFontSizeMultiplier={DISPLAY_TEXT_SCALE}
                  testID="pantry-scanned-packs"
                >
                  {intl.formatMessage({ id: "groceries.pantry.packs" }, { count: list.packs })}
                </Text>
              ) : null}
            </View>
            <PillButton
              disabled={!adding.canAdd}
              label={intl.formatMessage({ id: "common.actions.save" })}
              testID="pantry-scan-save"
              tone="accent"
              onPress={() => {
                if (save()) router.dismiss(2);
              }}
            />
          </View>
          <ScrollView
            className="flex-1"
            contentContainerClassName="gap-3 px-4 pt-1 pb-4"
            showsVerticalScrollIndicator={false}
          >
            <ToAddList
              heading={false}
              packs={list.packs}
              rows={list.rows}
              onOpen={openRow}
              onRemove={(row) => list.remove(row.key)}
            />
            <Card>
              <CardRow first label={intl.formatMessage({ id: "groceries.panel.addAnother" })}>
                <Switch
                  accessibilityLabel={intl.formatMessage({ id: "groceries.panel.addAnother" })}
                  isSelected={another}
                  testID="pantry-scan-another"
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
