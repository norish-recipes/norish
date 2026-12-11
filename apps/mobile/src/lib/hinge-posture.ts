import { createMark } from "@/lib/mark";

/** A foldable iPhone's hinge as UIKit reports it; "open" anywhere without one. */
export type Posture = "closed" | "halfOpen" | "open";

// A mark, as the probe sits in cook mode and the window rules read it from any screen.
export const hingePosture = createMark<Posture>("open");

/** The hinge's posture while a `HingeProbe` is mounted, else "open". */
export const useHingePosture = hingePosture.use;
