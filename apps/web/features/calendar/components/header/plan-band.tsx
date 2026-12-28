"use client";

import { useState } from "react";
import AddPlannedMeals from "@/components/Panel/consumers/add-planned-meals";
import { ShoppingCartIcon } from "@heroicons/react/16/solid";
import { Button, Tabs } from "@heroui/react";
import { useTranslations } from "next-intl";

import { usePlanSwitch } from "@norish/shared-react/calendar";
import { cssHeaderControl, cssHeaderIcon, cssHeaderTab } from "@norish/web/config/css-tokens";

/** The calendar's header, on a band of its own, the bar's room included, that stays at the top as
 * the days scroll under it, never over a day: adding planned meals to Groceries and, while a meal
 * plan is shared, the plan toggle. */
export function PlanBand() {
  const t = useTranslations("calendar.plans");
  const tPanel = useTranslations("groceries.panel");
  const { choices, isSelected, select } = usePlanSwitch();
  const [addingMeals, setAddingMeals] = useState(false);
  const isShared = choices.length > 0;

  return (
    <div
      className="bg-background sticky top-0 z-30 -mx-4 -mt-[calc(1.5rem+env(safe-area-inset-top))] mb-2 flex shrink-0 items-center justify-end gap-2 px-4 pt-[calc(1.5rem+env(safe-area-inset-top))] pb-2 md:-mx-6 md:-mt-24 md:px-10 md:pt-24"
      data-testid="calendar-plan-band"
    >
      <Button
        className={`shrink-0 rounded-full px-3 font-medium ${cssHeaderControl}`}
        size="md"
        variant="tertiary"
        onPress={() => setAddingMeals(true)}
      >
        <ShoppingCartIcon aria-hidden className={cssHeaderIcon} />
        {/* Beside the toggle a phone has room for the cart alone. */}
        <span className={isShared ? "sr-only md:not-sr-only" : undefined}>
          {tPanel("addToGroceries")}
        </span>
      </Button>
      {isShared ? (
        <Tabs
          className="min-w-0"
          data-testid="calendar-plan-toggle"
          selectedKey={choices.find(isSelected)?.key ?? "own"}
          onSelectionChange={(key) => {
            const choice = choices.find((option) => option.key === key);

            if (choice) select(choice.plan);
          }}
        >
          <Tabs.ListContainer className="min-w-0">
            <Tabs.List aria-label={t("label")} className="max-w-full min-w-0 p-0.5">
              {choices.map((choice) => (
                <Tabs.Tab
                  key={choice.key}
                  className={`w-auto min-w-0 flex-auto ${cssHeaderTab}`}
                  data-testid={`calendar-plan-${choice.kind}`}
                  id={choice.key}
                >
                  <span className="truncate">
                    {choice.kind === "all" ? t(choice.message) : choice.name}
                  </span>
                  <Tabs.Indicator />
                </Tabs.Tab>
              ))}
            </Tabs.List>
          </Tabs.ListContainer>
        </Tabs>
      ) : null}
      <AddPlannedMeals open={addingMeals} onOpenChange={setAddingMeals} />
    </div>
  );
}
