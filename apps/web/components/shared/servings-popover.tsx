"use client";

import type { ComponentProps } from "react";
import { PanelPortal } from "@/components/Panel/Panel";
import { ServingsStepper } from "@/components/shared/servings-stepper";
import { UserIcon } from "@heroicons/react/16/solid";
import { Button, Popover } from "@heroui/react";

/** A meal's servings as a chip, which opens a − n + popover. Labels are passed in: a toast has
 * no intl. */
export function ServingsPopover({
  servings,
  labels,
  onChange,
  onOpenChange,
  placement,
  offset,
  className,
  isDisabled,
}: {
  servings: number;
  labels: { servings: string; decrease: string; increase: string };
  onChange: (servings: number) => void;
  onOpenChange?: (open: boolean) => void;
  placement: ComponentProps<typeof Popover.Content>["placement"];
  offset?: number;
  className?: string;
  isDisabled?: boolean;
}) {
  return (
    <Popover onOpenChange={onOpenChange}>
      <Button
        aria-label={`${labels.servings}: ${servings}`}
        className={className}
        isDisabled={isDisabled}
        size="sm"
        variant="secondary"
      >
        <UserIcon aria-hidden className="size-4" />
        {servings}
      </Button>
      <PanelPortal>
        {/* Over an open panel the body takes no presses, and a toast's popover is portalled there. */}
        <Popover.Content className="pointer-events-auto" offset={offset} placement={placement}>
          <Popover.Dialog className="flex items-center gap-4">
            <span className="text-sm font-medium">{labels.servings}</span>
            <ServingsStepper
              decreaseLabel={labels.decrease}
              increaseLabel={labels.increase}
              servings={servings}
              onChange={onChange}
            />
          </Popover.Dialog>
        </Popover.Content>
      </PanelPortal>
    </Popover>
  );
}
