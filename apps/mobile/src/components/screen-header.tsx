import type { HeaderItem, ScreenOptions } from "@/lib/header-item";
import type { PageAction } from "@/lib/page-action";
import React from "react";
import { useOnSheet } from "@/components/on-sheet";
import { PageActionBarItem, useTimerBarItems } from "@/components/side-bar-items";
import { Stack } from "expo-router";

/** A screen's header: `left`, `right` with the timer badge last (none on a sheet), and with `action`
 * it as glass on a side-bar window. Leave `right` out where a ScreenHeader nested in the page sets it. */
export function ScreenHeader({
  left,
  right,
  action,
  onTimers,
  options,
}: {
  left?: HeaderItem[];
  right?: HeaderItem[];
  action?: PageAction | null;
  /** What the timer badge opens, where not the timer list. */
  onTimers?: () => void;
  options?: ScreenOptions;
}) {
  const timer = useTimerBarItems(onTimers);
  const onSheet = useOnSheet();

  return (
    <>
      {action ? <PageActionBarItem action={action} /> : null}
      <Stack.Screen
        options={{
          ...options,
          ...(left ? { unstable_headerLeftItems: () => left } : {}),
          ...(right
            ? { unstable_headerRightItems: () => [...right, ...(onSheet ? [] : timer)] }
            : {}),
        }}
      />
    </>
  );
}
