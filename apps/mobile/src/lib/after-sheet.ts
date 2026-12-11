import { useEffect, useId, useLayoutEffect, useSyncExternalStore } from "react";
import { router } from "expo-router";

/** A row's tap: close the sheet, then `open` once that sheet has gone. */
type Wait = { sheet: string; open: () => void; closed: boolean; gone: boolean };

let waiting: Wait | null = null;
const listeners = new Set<() => void>();

/** Every change to `waiting` goes through here, so the touch shield hears each one. */
function setWaiting(next: Wait | null) {
  waiting = next;
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);

  return () => listeners.delete(listener);
}

const isWaiting = () => waiting !== null;

/** True from a tap that queued an open until that open runs or is dropped. */
export function useSheetOpenWaiting(): boolean {
  return useSyncExternalStore(subscribe, isWaiting);
}
/** The sheet whose presentation has not finished: UIKit would only start a close once it ends. */
let presenting: string | null = null;

function sheetMounted(sheet: string) {
  presenting = sheet;
}

/** A sheet closed by us goes on to its dismissal; one swiped or replaced first drops its tap. */
function sheetUnmounted(sheet: string) {
  if (presenting === sheet) presenting = null;
  if (waiting?.sheet !== sheet) return;
  if (waiting.closed) waiting.gone = true;
  else setWaiting(null);
}

/** A sheet's mount: it presents until its stack's next finished transition. Returns the id
 * `openAfterSheet` ties a tap to. */
export function useSheetPresenting(): string {
  const sheetId = useId();

  useLayoutEffect(() => {
    sheetMounted(sheetId);

    return () => sheetUnmounted(sheetId);
  }, [sheetId]);

  return sheetId;
}

/** Goes back in `stack`, else, as its first screen (opened by a link), to home. */
export function backOrHome(stack: { canGoBack: () => boolean; goBack: () => void }) {
  if (stack.canGoBack()) stack.goBack();
  else router.replace("/");
}

/** Leaves the sheet showing: back to the screen under it, else home. */
export function closeSheet() {
  backOrHome({ canGoBack: router.canGoBack, goBack: router.back });
}

/** Closes `sheet` once presented and runs `open` once it has gone (on the stack's first screen,
 * home then `open`); false, doing nothing, while a tap already waits. */
export function openAfterSheet(sheet: string, open: () => void): boolean {
  if (waiting) return false;
  if (!router.canGoBack()) {
    if (presenting === sheet) presenting = null;
    router.replace("/");
    open();

    return true;
  }
  const wait = { sheet, open, closed: presenting !== sheet, gone: false };

  setWaiting(wait);
  if (wait.closed) router.back();

  return true;
}

/** A sheet stack's finished transition: ends a presentation, else, once the sheet has unmounted,
 * its dismissal. Not a hook's closure: React Compiler 1.0 folds a read-then-clear of module state there. */
function transitionFinished() {
  const wait = waiting;

  if (presenting) {
    const sheet = presenting;

    presenting = null;
    if (wait?.sheet === sheet && !wait.closed) {
      wait.closed = true;
      router.back();
    }

    return;
  }
  if (!wait?.gone) return;
  setWaiting(null);
  wait.open();
}

function reset() {
  setWaiting(null);
  presenting = null;
}

/** A stack's `onFinishTransitioning` for the sheets it presents; unmounting it drops what waits. */
export function useSheetExit() {
  useEffect(() => reset, []);

  return transitionFinished;
}
