"use client";

import { useSyncExternalStore } from "react";

let open = 0;
const listeners = new Set<() => void>();

function count(by: number) {
  open += by;
  listeners.forEach((listener) => listener());
}

/** Counts a bottom panel as open until the returned function runs. */
export function markPanelOpen(): () => void {
  count(1);

  return () => count(-1);
}

function subscribe(listener: () => void) {
  listeners.add(listener);

  return () => listeners.delete(listener);
}

export function usePanelOpen(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => open > 0,
    () => false
  );
}
