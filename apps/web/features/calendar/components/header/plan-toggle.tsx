"use client";

import { ToggleButton, ToggleButtonGroup } from "@heroui/react";
import { useTranslations } from "next-intl";

import { usePlanSwitch } from "@norish/shared-react/calendar";

/** The calendar's header: the plan toggle, shown only while a meal plan is shared with the
 * household. It sits in the page's flow, as Groceries' switch does, so it never covers a day. */
export function PlanToggle() {
  const t = useTranslations("calendar.plans");
  const { choices, isSelected, select } = usePlanSwitch();

  if (choices.length === 0) return null;
  const selected = choices.find(isSelected)?.key ?? "own";

  return (
    <div className="mb-4 flex min-h-10 shrink-0 items-center justify-end px-4">
      <ToggleButtonGroup
        className="bg-surface rounded-full"
        data-testid="calendar-plan-toggle"
        disallowEmptySelection
        aria-label={t("label")}
        selectedKeys={[selected]}
        selectionMode="single"
        size="sm"
        onSelectionChange={(keys) => {
          const [key] = Array.from(keys);
          const choice = choices.find((option) => option.key === key);

          if (choice) select(choice.plan);
        }}
      >
        {choices.map((choice, index) => (
          <ToggleButton
            key={choice.key}
            data-testid={`calendar-plan-${choice.kind}`}
            id={choice.key}
          >
            {index > 0 && <ToggleButtonGroup.Separator />}
            {choice.kind === "all" ? t(choice.message) : choice.name}
          </ToggleButton>
        ))}
      </ToggleButtonGroup>
    </div>
  );
}
