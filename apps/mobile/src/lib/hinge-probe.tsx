import type { Posture } from "@/lib/hinge-posture";
import type { ViewProps } from "react-native";
import React, { useEffect } from "react";
import { hingePosture } from "@/lib/hinge-posture";
import { requireNativeView, requireOptionalNativeModule } from "expo";

type HingeEvent = { nativeEvent: { posture: Posture; angle: number } };

// Null off iOS; on an iOS without `UIHingeInteraction` the view mounts and reports nothing.
const NativeProbe = requireOptionalNativeModule("HingePosture")
  ? requireNativeView<ViewProps & { onHingeChange: (event: HingeEvent) => void }>("HingePosture")
  : null;

/** Reports the hinge's posture while mounted, and "open" again once it unmounts. */
export function HingeProbe() {
  useEffect(() => () => hingePosture.set("open"), []);

  if (!NativeProbe) return null;

  return (
    <NativeProbe
      pointerEvents="none"
      style={{ position: "absolute", width: 0, height: 0 }}
      onHingeChange={(event) => hingePosture.set(event.nativeEvent.posture)}
    />
  );
}
