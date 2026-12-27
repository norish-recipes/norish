"use client";

import { useState } from "react";
import { ServingsStepper } from "@/components/shared/servings-stepper";
import { showActionToast } from "@/lib/ui/action-toast";
import { UserIcon } from "@heroicons/react/16/solid";
import { toast } from "@heroui/react";

import type { RandomPlanned } from "@norish/shared-react/calendar";

export type PlannedToastLabels = {
  planned: string;
  servings: string;
  decrease: string;
  increase: string;
};

function ToastServings({
  planned,
  labels,
}: {
  planned: RandomPlanned;
  labels: PlannedToastLabels;
}) {
  const [servings, setServings] = useState(planned.servings);

  return (
    <span className="flex items-center justify-between gap-4">
      <span>{labels.servings}</span>
      <ServingsStepper
        decreaseLabel={labels.decrease}
        increaseLabel={labels.increase}
        servings={servings}
        onChange={(next) => {
          setServings(next);
          planned.setServings(next);
        }}
      />
    </span>
  );
}

/** "<recipe> planned", its servings as the action; pressing them opens the − n + popover. */
export function showPlannedToast(planned: RandomPlanned, labels: PlannedToastLabels) {
  showActionToast(labels.planned, {
    action: {
      label: (
        <>
          <UserIcon aria-hidden className="size-4" />
          {planned.servings}
        </>
      ),
      ariaLabel: `${labels.servings}: ${planned.servings}`,
      // The popover is a toast too: it takes this one's place, above any panel.
      onPress: () =>
        void toast(<ToastServings labels={labels} planned={planned} />, { timeout: 10000 }),
    },
  });
}
