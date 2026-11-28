"use client";

import { ToggleButton, ToggleButtonGroup } from "@heroui/react";
import { useTranslations } from "next-intl";

import { usePlanSwitch } from "@norish/shared-react/calendar";

/** The calendar's header: the plan toggle, shown only while a meal plan is shared with the
 * household; the reader's own plan, each sharing household's, or both layered. */
export function PlanToggle() {
  const t = useTranslations("calendar.plans");
  const { choices, isSelected, select } = usePlanSwitch();

  if (choices.length === 0) return null;
  const selected = choices.find(isSelected)?.key ?? "own";

  return (
    <div className="flex justify-end px-4 pt-2 pb-1">
      <ToggleButtonGroup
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
            {choice.kind === "all" ? t(choice.households > 1 ? "all" : "both") : choice.name}
          </ToggleButton>
        ))}
      </ToggleButtonGroup>
    </div>
  );
}
