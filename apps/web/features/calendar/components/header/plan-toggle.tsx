"use client";

import { ToggleButton, ToggleButtonGroup } from "@heroui/react";
import { useTranslations } from "next-intl";

import { usePlanSwitch } from "@norish/shared-react/calendar";

/** The calendar's header, while a meal plan is shared: the plan toggle on a band of its own, the
 * bar's room included, that stays at the top as the days scroll under it, never over a day. */
export function PlanToggle() {
  const t = useTranslations("calendar.plans");
  const { choices, isSelected, select } = usePlanSwitch();

  if (choices.length === 0) return null;
  const selected = choices.find(isSelected)?.key ?? "own";

  return (
    <div
      className="bg-background sticky top-0 z-30 -mx-4 -mt-[calc(1.5rem+env(safe-area-inset-top))] mb-2 flex shrink-0 justify-center px-4 pt-[calc(1.5rem+env(safe-area-inset-top))] pb-2 md:-mx-6 md:-mt-24 md:px-6 md:pt-24"
      data-testid="calendar-plan-band"
    >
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
