"use client";

import { ActionButton } from "@/components/shared/action-button";
import { useTranslations } from "next-intl";

/** A row's state and the one button that flips it: Remove while it holds, Add once it doesn't. */
export function StateRow({
  on,
  label,
  offLabel,
  testId,
  disabled,
  onChange,
}: {
  on: boolean;
  label: string;
  offLabel: string;
  testId: string;
  disabled?: boolean;
  onChange: (on: boolean) => void;
}) {
  const tActions = useTranslations("common.actions");

  return (
    <div className="flex min-h-12 items-center justify-between gap-3 py-1" data-testid={testId}>
      <span className="font-medium">{on ? label : offLabel}</span>
      <ActionButton
        action={on ? "remove" : "add"}
        isDisabled={disabled}
        variant={on ? undefined : "tertiary"}
        onPress={() => onChange(!on)}
      >
        {tActions(on ? "remove" : "add")}
      </ActionButton>
    </div>
  );
}
