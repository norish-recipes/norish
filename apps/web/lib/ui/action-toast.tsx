"use client";

import type { ReactNode } from "react";
import { Button, toast } from "@heroui/react";

type ActionToastOptions = {
  description?: ReactNode;
  variant?: "default" | "accent" | "success" | "warning" | "danger";
  timeout?: number;
  action: { label: string; onPress: () => void };
  /** The action is nowhere else (Undo, Retry): its time stops while a newer toast covers it. */
  onlyHere?: boolean;
};

/** Stops this toast's time while a newer one covers it, so its action is still there afterwards. */
function pauseWhileCovered(key: string) {
  const queue = toast.getQueue();
  const timer = queue.visibleToasts.find((shown) => shown.key === key)?.timer;

  if (!timer) return;
  const resume = timer.resume;
  let covered = false;
  const stop = queue.subscribe(() => {
    const at = queue.visibleToasts.findIndex((shown) => shown.key === key);

    if (at === -1) return stop();
    if (at > 0 === covered) return;
    covered = at > 0;
    // The region resumes every toast as the pointer or focus leaves it, a covered one too.
    timer.resume = covered ? () => {} : resume;
    if (covered) timer.pause();
    else timer.resume();
  });
}

/**
 * A toast with one action (Undo, Import, Open) that stays on the title's line
 * at every width: HeroUI's own action drops under the title on a phone. It stays
 * 8 s in view; pressing the action closes it and runs it once. Returns the toast's key.
 */
export function showActionToast(
  title: ReactNode,
  { action, onlyHere, ...options }: ActionToastOptions
) {
  // The button stays pressable while the toast animates out.
  let pressed = false;
  const key: string = toast(
    <span className="flex w-full items-center justify-between gap-3" data-action-toast>
      <span className="min-w-0">{title}</span>
      <Button
        className="shrink-0"
        size="sm"
        variant="secondary"
        onPress={() => {
          if (pressed) return;
          pressed = true;
          toast.close(key);
          action.onPress();
        }}
      >
        {action.label}
      </Button>
    </span>,
    { ...options, timeout: options.timeout ?? 8000 }
  );

  if (onlyHere) pauseWhileCovered(key);

  return key;
}
