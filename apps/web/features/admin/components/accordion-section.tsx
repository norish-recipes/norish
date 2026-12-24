"use client";

import type { ReactNode } from "react";
import { useState } from "react";
import { Accordion, Chip } from "@heroui/react";

import { UnsavedChangesChip } from "./unsaved-changes-chip";

/**
 * One section of a card's accordion: its title, subtitle and badges, and the unsaved-changes chip
 * while the form it holds reports edits through the `onDirtyChange` it is handed.
 */
export function AccordionSection({
  id,
  title,
  subtitle,
  badges,
  value,
  needs,
  domId,
  children,
}: {
  id: string;
  title: string;
  subtitle: string;
  badges?: ReactNode;
  /** The current value, at the row's end; on a phone it takes the subtitle's place. */
  value?: string;
  /** Why the section can't work yet, said where the value is. */
  needs?: string;
  /** An element id, for a link that scrolls to the section. */
  domId?: string;
  children: ReactNode | ((onDirtyChange: (isDirty: boolean) => void) => ReactNode);
}) {
  const [isDirty, setIsDirty] = useState(false);

  return (
    <Accordion.Item className="scroll-mt-24" id={id}>
      <Accordion.Heading id={domId}>
        <Accordion.Trigger className="gap-3">
          <div className="flex min-w-0 flex-1 flex-col items-start gap-1 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
            <div className="flex min-w-0 flex-col items-start gap-1">
              <div className="flex flex-wrap items-center gap-2">
                {title}
                {badges}
                {isDirty && <UnsavedChangesChip />}
              </div>
              <span className={`text-muted text-sm ${value || needs ? "max-sm:hidden" : ""}`}>
                {subtitle}
              </span>
            </div>
            {(value || needs) && (
              <div className="flex flex-wrap items-center gap-2 sm:max-w-1/2 sm:justify-end sm:text-end">
                {needs && (
                  <Chip className="shrink-0" size="sm" variant="soft">
                    {needs}
                  </Chip>
                )}
                {value && <span className="max-sm:text-muted text-sm break-words">{value}</span>}
              </div>
            )}
          </div>
          <Accordion.Indicator />
        </Accordion.Trigger>
      </Accordion.Heading>
      <Accordion.Panel>
        <Accordion.Body>
          {typeof children === "function" ? children(setIsDirty) : children}
        </Accordion.Body>
      </Accordion.Panel>
    </Accordion.Item>
  );
}
