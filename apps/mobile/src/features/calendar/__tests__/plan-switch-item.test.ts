import { describe, expect, it, vi } from "vitest";

import type { PlanChoice } from "@norish/shared-react/calendar";

import { planSwitchItems } from "../components/plan-switch-item";

const intl = { formatMessage: ({ id }: { id: string }) => id } as never;
const SMITHS = "11111111-1111-4111-8111-111111111111";
const CHOICES: PlanChoice[] = [
  { key: "own", kind: "own", plan: undefined, name: "Snug Bowl" },
  { key: SMITHS, kind: "household", plan: { householdId: SMITHS }, name: "The Smiths" },
  { key: "all", kind: "all", plan: "all", message: "both" },
];

const switchOf = (choices: PlanChoice[], selected = "own") => ({
  plan: undefined,
  choices,
  showsOwn: true,
  isSelected: (choice: PlanChoice) => choice.key === selected,
  select: vi.fn(),
});

describe("the calendar's plan switch in the bar", () => {
  it("is not there while no meal plan is shared with the household", () => {
    expect(planSwitchItems(intl, switchOf([]))).toEqual([]);
  });

  it("offers each plan by name, both plans last, with the shown one checked", () => {
    const planSwitch = switchOf(CHOICES, SMITHS);
    const [item] = planSwitchItems(intl, planSwitch);

    if (item?.type !== "menu") throw new Error("not a menu");
    expect(item.menu.items).toMatchObject([
      { label: "Snug Bowl", state: "off" },
      { label: "The Smiths", state: "on" },
      { label: "calendar.plans.both", state: "off" },
    ]);

    const both = item.menu.items[2];

    if (both?.type === "action") both.onPress();
    expect(planSwitch.select).toHaveBeenCalledWith("all");
  });
});
