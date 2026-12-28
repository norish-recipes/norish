"use client";

import { useRef } from "react";
import { ServingsPopover } from "@/components/shared/servings-popover";
import { toast } from "@heroui/react";
import { UNSAFE_PortalProvider } from "react-aria";

import type { RandomPlanned } from "@norish/shared-react/calendar";
import { PLANNED_TOAST_MS, usePlannedServings } from "@norish/shared-react/calendar";

export type PlannedToastLabels = {
  planned: string;
  servings: string;
  decrease: string;
  increase: string;
};

function PlannedToast({
  planned,
  labels,
  onOpenChange,
}: {
  planned: RandomPlanned;
  labels: PlannedToastLabels;
  onOpenChange: (open: boolean) => void;
}) {
  const { servings, changeServings, setIsOpen } = usePlannedServings(planned);
  const ref = useRef<HTMLSpanElement>(null);

  return (
    <span ref={ref} className="flex w-full items-center justify-between gap-3" data-action-toast>
      <span className="min-w-0">{labels.planned}</span>
      {/* Into the fixed toast region: from <body>, an open panel throws the popover off screen. */}
      <UNSAFE_PortalProvider
        getContainer={() => ref.current?.closest<HTMLElement>("[data-slot=toast-region]") ?? null}
      >
        <ServingsPopover
          className="shrink-0"
          labels={labels}
          offset={16}
          placement="top end"
          servings={servings}
          onChange={changeServings}
          onOpenChange={(open) => {
            setIsOpen(open);
            onOpenChange(open);
          }}
        />
      </UNSAFE_PortalProvider>
    </span>
  );
}

/** "<recipe> planned", with the meal's servings as a chip that opens the − n + popover. */
export function showPlannedToast(planned: RandomPlanned, labels: PlannedToastLabels) {
  let key = "";
  let dismissed = false;
  // The toast stays while its popover is open, and counts down again once it shuts.
  const content = (
    <PlannedToast
      labels={labels}
      planned={planned}
      onOpenChange={(open) => {
        // `update` adds a toast that is gone all over again.
        if (!dismissed) toast.update(key, content, { timeout: open ? 0 : PLANNED_TOAST_MS });
      }}
    />
  );

  key = toast(content, { timeout: PLANNED_TOAST_MS, onClose: () => (dismissed = true) });
}
