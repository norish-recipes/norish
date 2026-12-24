"use client";

import type { ReactNode } from "react";
import { AdjustmentsHorizontalIcon } from "@heroicons/react/16/solid";
import { Button, Disclosure } from "@heroui/react";

/** The settings of a section most servers leave alone, folded behind one button that names them. */
export function AdvancedDisclosure({ label, children }: { label: string; children: ReactNode }) {
  return (
    <Disclosure>
      <Disclosure.Heading>
        <Button
          className="h-auto min-h-9 py-1 text-start whitespace-normal"
          slot="trigger"
          variant="tertiary"
        >
          <AdjustmentsHorizontalIcon aria-hidden className="size-4 shrink-0" />
          {label}
          <Disclosure.Indicator />
        </Button>
      </Disclosure.Heading>
      <Disclosure.Content>
        <Disclosure.Body className="flex flex-col gap-4 px-0 pt-4 pb-1">{children}</Disclosure.Body>
      </Disclosure.Content>
    </Disclosure>
  );
}
