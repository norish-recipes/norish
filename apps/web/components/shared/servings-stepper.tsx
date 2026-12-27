import { IconActionButton } from "@/components/shared/action-button";

type ServingsStepperProps = {
  servings: number;
  onChange: (servings: number) => void;
  decreaseLabel: string;
  increaseLabel: string;
};

/** A Planned Meal's servings: whole, from one. Labels are passed in: a toast has no intl. */
export function ServingsStepper({
  servings,
  onChange,
  decreaseLabel,
  increaseLabel,
}: ServingsStepperProps) {
  return (
    <div className="inline-flex items-center gap-2">
      <IconActionButton
        action="decrease"
        className="bg-surface-secondary"
        isDisabled={servings <= 1}
        label={decreaseLabel}
        size="sm"
        onPress={() => onChange(servings - 1)}
      />
      <span className="min-w-8 text-center text-sm font-semibold" data-testid="servings-value">
        {servings}
      </span>
      <IconActionButton
        action="increase"
        className="bg-surface-secondary"
        label={increaseLabel}
        size="sm"
        onPress={() => onChange(servings + 1)}
      />
    </div>
  );
}
