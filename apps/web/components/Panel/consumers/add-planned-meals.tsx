"use client";

import type { ReactNode } from "react";
import { useState } from "react";
import { LinesCard } from "@/components/Panel/consumers/grocery-lines";
import { ByGroceries } from "@/components/Panel/consumers/planned-meals-by-groceries";
import { ByMeal } from "@/components/Panel/consumers/planned-meals-by-meal";
import Panel, { PanelPortal } from "@/components/Panel/Panel";
import { ActionButton, ActionButtonGroup } from "@/components/shared/action-button";
import { EmptyState } from "@/components/shared/empty-state";
import { NeedsConnection } from "@/components/shared/needs-connection";
import { ServingsStepper } from "@/components/shared/servings-stepper";
import { ChevronDownIcon } from "@heroicons/react/16/solid";
import { CalendarIcon, ExclamationTriangleIcon } from "@heroicons/react/24/outline";
import { Button, Popover, Skeleton, Tabs } from "@heroui/react";
import { useLocale, useTranslations } from "next-intl";

import type { MealAhead } from "@norish/shared-react/calendar";
import { usePlannedMeals } from "@norish/shared-react/calendar";
import { slotTranslationKeys } from "@norish/shared-react/calendar/todays-meals";
import { useMealGroceries } from "@norish/shared-react/groceries";
import { useIngredientIcons } from "@norish/shared-react/ingredients";
import { useDevicePreference } from "@norish/shared-react/reader";
import { useMealFoods } from "@norish/shared-react/recipes";
import { PLANNED_MEALS_DAYS_MAX } from "@norish/shared/contracts/zod/device-preferences";
import { parseDateKey } from "@norish/shared/lib/helpers";
import {
  cssHeaderControl,
  cssHeaderIcon,
  cssHeaderTab,
  cssHeaderTabList,
} from "@norish/web/config/css-tokens";

const VIEWS = ["byMeal", "byGroceries"] as const;

type View = (typeof VIEWS)[number];

/** "Today · Dinner", "Mon, Dec 28 · Lunch". */
function useMealTime(today: string) {
  const locale = useLocale();
  const tSlots = useTranslations("common.slots");
  const tMobile = useTranslations("calendar.mobile");
  const day = new Intl.DateTimeFormat(locale, { weekday: "short", month: "short", day: "numeric" });

  return ({ date, slot }: MealAhead, instead?: string) =>
    `${date === today ? tMobile("today") : day.format(parseDateKey(date))} · ${
      instead ?? tSlots(slotTranslationKeys[slot])
    }`;
}

/** How many days ahead the panel looks, today first. */
function DaysPopover({ days, onChange }: { days: number; onChange: (days: number) => void }) {
  const t = useTranslations("groceries.plannedMeals");

  return (
    <Popover>
      <Button className={`ms-auto shrink-0 px-3 ${cssHeaderControl}`} size="sm" variant="tertiary">
        {t("dayCount", { count: days })}
        <ChevronDownIcon aria-hidden className={cssHeaderIcon} />
      </Button>
      <PanelPortal>
        <Popover.Content placement="bottom end">
          <Popover.Dialog className="flex items-center gap-4">
            <span className="text-sm font-medium">{t("days")}</span>
            <ServingsStepper
              decreaseLabel={t("fewerDays")}
              increaseLabel={t("moreDays")}
              max={PLANNED_MEALS_DAYS_MAX}
              servings={days}
              onChange={onChange}
            />
          </Popover.Dialog>
        </Popover.Content>
      </PanelPortal>
    </Popover>
  );
}

function ViewTabs({ view, onChange }: { view: View; onChange: (view: View) => void }) {
  const t = useTranslations("groceries.plannedMeals");

  return (
    <Tabs
      className="min-w-0"
      selectedKey={view}
      onSelectionChange={(key) => onChange(key === "byGroceries" ? "byGroceries" : "byMeal")}
    >
      <Tabs.ListContainer>
        <Tabs.List aria-label={t("title")} className={cssHeaderTabList}>
          {VIEWS.map((id) => (
            <Tabs.Tab key={id} className={cssHeaderTab} id={id}>
              {t(id)}
              <Tabs.Indicator />
            </Tabs.Tab>
          ))}
        </Tabs.List>
      </Tabs.ListContainer>
    </Tabs>
  );
}

function MealsSkeleton() {
  return Array.from({ length: 6 }, (_, index) => (
    <div key={index} className="flex min-h-12 items-center gap-3 px-4 py-3">
      <Skeleton className="size-6 shrink-0 rounded-full" />
      <div className="flex flex-1 flex-col gap-2 py-1">
        <Skeleton className="h-4 w-3/5 rounded" />
        <Skeleton className="h-3 w-2/5 rounded" />
      </div>
      <Skeleton className="h-8 w-14 shrink-0 rounded-full" />
    </div>
  ));
}

/** The panel's content, mounted while it is open: each opening starts from what is to buy. */
function AddPlannedMealsContent({ onClose }: { onClose: () => void }) {
  const t = useTranslations("groceries.plannedMeals");
  const tPanel = useTranslations("groceries.panel");
  const tActions = useTranslations("common.actions");
  const locale = useLocale();
  const [days, setDays] = useDevicePreference("plannedMealsDays");
  const [view, setView] = useState<View>("byMeal");
  const planned = usePlannedMeals(days);
  const { meals } = planned;
  const foods = useMealFoods(meals);
  const choice = useMealGroceries(
    meals.map(({ id, servings }, index) => ({ id, servings, ...foods[index]! })),
    { locale, plan: planned, onAdded: onClose }
  );
  const timeOf = useMealTime(planned.today);

  useIngredientIcons(foods.flatMap((own) => own.foods.map((food) => food.ingredientId)));

  const notice = (content: ReactNode) => (
    <div className="border-border bg-surface rounded-xl border px-4 py-2">{content}</div>
  );
  let body: ReactNode;

  if (choice.state === "failed") {
    body = notice(
      <EmptyState
        action={
          <Button size="sm" variant="tertiary" onPress={choice.retry}>
            {tActions("retry")}
          </Button>
        }
        icon={ExclamationTriangleIcon}
        title={t("failed")}
        variant="row"
      />
    );
  } else if (choice.state === "empty") {
    body = notice(<EmptyState icon={CalendarIcon} title={t("empty")} variant="row" />);
  } else if (choice.state === "loading") {
    body = (
      <LinesCard data-testid="planned-meals-loading" name={t("meals")}>
        <MealsSkeleton />
      </LinesCard>
    );
  } else if (view === "byGroceries") {
    body = <ByGroceries choice={choice} meals={meals} timeOf={timeOf} />;
  } else {
    body = (
      <ByMeal
        choice={choice}
        meals={meals}
        timeOf={timeOf}
        unreadable={
          new Set(
            meals.flatMap(({ id }, index) => (foods[index]!.state === "unreadable" ? [id] : []))
          )
        }
        onServings={planned.setServings}
        onServingsChosen={planned.saveServings}
      />
    );
  }

  return (
    <>
      <Panel.Body fills>
        <div className="mb-3 flex shrink-0 items-center justify-between gap-2">
          {choice.state === "failed" || choice.state === "empty" ? null : (
            <ViewTabs view={view} onChange={setView} />
          )}
          <DaysPopover days={days} onChange={setDays} />
        </div>
        {choice.pantryUnavailable ? (
          <p className="text-muted mb-2 px-1 text-xs" data-testid="pantry-unavailable">
            {tPanel("pantryUnavailable")}
          </p>
        ) : null}
        <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto overscroll-contain pb-1">
          {body}
        </div>
      </Panel.Body>
      <Panel.Footer>
        <ActionButtonGroup
          start={
            choice.isOffline ? <NeedsConnection>{t("needsConnection")}</NeedsConnection> : null
          }
        >
          <ActionButton action="add" isDisabled={!choice.canAdd} onPress={() => void choice.add()}>
            {tActions("add")}
          </ActionButton>
        </ActionButtonGroup>
      </Panel.Footer>
    </>
  );
}

/** Adds the groceries of several of the household's Planned Meals at once. */
export default function AddPlannedMeals({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const t = useTranslations("groceries.plannedMeals");
  // A panel opened again as it closes keeps its content, which has just added its choice.
  const [wasOpen, setWasOpen] = useState(open);
  const [opening, setOpening] = useState(0);

  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) setOpening(opening + 1);
  }

  return (
    <Panel open={open} title={t("title")} onOpenChange={onOpenChange}>
      <AddPlannedMealsContent key={opening} onClose={() => onOpenChange(false)} />
    </Panel>
  );
}
