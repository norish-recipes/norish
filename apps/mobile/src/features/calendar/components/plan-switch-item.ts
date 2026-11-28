import type { HeaderItem } from "@/lib/header-item";
import type { IntlShape } from "react-intl";

import type { PlanChoice, usePlanSwitch } from "@norish/shared-react/calendar";

/** A choice's name: a household's, or both (all) plans layered. */
const choiceLabel = (intl: IntlShape, choice: PlanChoice) =>
  choice.kind === "all"
    ? intl.formatMessage({ id: `calendar.plans.${choice.message}` })
    : choice.name;

/** The plan switch as a glass bar menu beside the avatar: the own plan, each sharing household's,
 * or both; none while no meal plan is shared with the household. */
export function planSwitchItems(
  intl: IntlShape,
  { choices, isSelected, select }: ReturnType<typeof usePlanSwitch>
): HeaderItem[] {
  if (choices.length === 0) return [];
  const label = intl.formatMessage({ id: "calendar.plans.label" });

  return [
    {
      type: "menu",
      label,
      accessibilityLabel: label,
      identifier: "calendar-plan-switch",
      icon: { type: "sfSymbol", name: "person.2" },
      menu: {
        items: choices.map((choice) => ({
          type: "action" as const,
          label: choiceLabel(intl, choice),
          state: isSelected(choice) ? ("on" as const) : ("off" as const),
          onPress: () => select(choice.plan),
        })),
      },
    },
  ];
}
