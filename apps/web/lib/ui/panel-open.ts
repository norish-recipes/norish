"use client";

import { create } from "zustand";

type PanelOpenState = {
  /** How many bottom panels are open: several can stack. */
  openCount: number;
  /** Counts a panel as open until the returned function runs. */
  markPanelOpen: () => () => void;
};

export const usePanelOpenStore = create<PanelOpenState>()((set) => ({
  openCount: 0,
  markPanelOpen: () => {
    set(({ openCount }) => ({ openCount: openCount + 1 }));

    return () => set(({ openCount }) => ({ openCount: openCount - 1 }));
  },
}));
