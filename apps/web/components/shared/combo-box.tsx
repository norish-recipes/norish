"use client";

import type { ComponentProps } from "react";
import { ComboBox } from "@heroui/react";

/** About eight rows. */
const LIST_MAX_HEIGHT = 320;

/** A list that only fades in. HeroUI's zoom and slide make React Aria's scroll to the chosen
 * row fall short, and it then scrolls the page to make up, which closes the list. */
const FADE_IN = "data-[entering=true]:[animation-name:heroui-overlay-fade-in]";

/** A combo box's list, a dropdown's height at most. React Aria's own limit is the whole window,
 * and a list that tall covers the page around its field. */
export function ComboBoxPopover({
  maxHeight = LIST_MAX_HEIGHT,
  ...props
}: Omit<ComponentProps<typeof ComboBox.Popover>, "className">) {
  return <ComboBox.Popover className={FADE_IN} maxHeight={maxHeight} {...props} />;
}

/** A combo box's chevron. React Aria focuses the field on a mouse press, which scrolls a half-hidden
 * field into view and closes the list; focusing it first, unscrolled, leaves it nothing to do. */
export function ComboBoxTrigger(props: ComponentProps<typeof ComboBox.Trigger>) {
  return (
    <ComboBox.Trigger
      onPointerDown={(event) => {
        if (event.pointerType === "touch") return;
        event.currentTarget
          .closest("[data-slot=combo-box]")
          ?.querySelector("input")
          ?.focus({ preventScroll: true });
      }}
      {...props}
    />
  );
}
