"use client";

import type { ReactNode } from "react";
import { Button, Dropdown, Label } from "@heroui/react";
import { twMerge } from "tailwind-merge";

import { cssButtonPill, cssButtonPillDanger } from "@norish/web/config/css-tokens";

export type PillMenuItemProps = {
  id: string;
  label: string;
  icon: ReactNode;
  onPress: () => void;
  /** The irreversible one: it reads and hovers danger. */
  danger?: boolean;
  labelClassName?: string;
  iconClassName?: string;
  isDisabled?: boolean;
  /** A second line under the label, e.g. a quiet enrichment failure. */
  description?: string;
  descriptionClassName?: string;
};

/** A `⋯` menu's row: a pill button with an icon and a label, inside a menu item that draws no
 * highlight of its own. */
export function PillMenuItem({
  id,
  label,
  icon,
  onPress,
  danger = false,
  labelClassName,
  iconClassName,
  isDisabled,
  description,
  descriptionClassName,
}: PillMenuItemProps) {
  return (
    <Dropdown.Item
      className="py-1 data-[focus=true]:bg-transparent data-[hovered=true]:bg-transparent"
      id={id}
      textValue={label}
    >
      <Button
        className={twMerge(
          "w-full justify-start bg-transparent",
          danger ? cssButtonPillDanger : cssButtonPill
        )}
        isDisabled={isDisabled}
        size="md"
        variant="tertiary"
        onPress={onPress}
      >
        <span className={iconClassName ?? (danger ? "text-danger" : "text-muted")}>{icon}</span>
        <span className="flex flex-col items-start">
          {/* The class goes on the Label itself: `.label` sets its own colour, so a colour
              inherited from a wrapper never lands. */}
          <Label
            className={twMerge(
              "text-sm font-medium",
              danger ? "text-danger" : null,
              labelClassName
            )}
          >
            {label}
          </Label>
          {description ? (
            <span className={`${descriptionClassName ?? "text-muted"} text-xs`}>{description}</span>
          ) : null}
        </span>
      </Button>
    </Dropdown.Item>
  );
}
