import { create } from "zustand";

/** The recogniser's level while nobody speaks, and once it ends. */
export const QUIET_LEVEL = -2;

/** The input level while listening, -2 (quiet) to 10, read by the level bars alone. */
export const useSpeechLevel = create<{ level: number }>()(() => ({ level: QUIET_LEVEL }));
