"use client";

import { useState } from "react";
import { IngredientIcon } from "@/components/ingredients/ingredient-icon";
import { RoundCheckbox } from "@/components/round-checkbox";
import SmartMarkdownRenderer from "@/components/shared/smart-markdown-renderer";
import { useUnitFormatter } from "@/hooks/use-unit-formatter";
import { useLocale } from "next-intl";

import type { UnitsMap } from "@norish/config/zod/server-config";
import type { SpellingRules } from "@norish/shared/lib/spelling-keys";
import { useLoadedSpellingRules } from "@norish/shared-react/config";
import { useDevicePreference } from "@norish/shared-react/reader";
import { useAmountDisplayPreference } from "@norish/shared-react/recipes";
import { formatLineAmount, pluralAmount } from "@norish/shared/lib/format-amount";
import { namesNoFood } from "@norish/shared/lib/ingredient-text";
import { sizeOfLine } from "@norish/shared/lib/spelling-keys";
import { toggled } from "@norish/shared/lib/toggled";
import { createUnitFormatter } from "@norish/shared/lib/unit-localization";

import { AnimatedNumber } from "./animated-number";

type IngredientLike = {
  ingredientName: string;
  amount: number | null;
  amountMax?: number | null;
  unit: string | null;
  systemUsed: string;
  order: number;
  /** The line's food, whose icon the surface read; absent until the server resolved it. */
  ingredientId?: string | null;
  /** The icon's address outright, where the surface has no ids to look it up by. */
  icon?: string | null;
};

type ReadonlyIngredientsListProps = {
  ingredients: IngredientLike[];
  systemUsed: string;
  interactive?: boolean;
  units?: UnitsMap;
  /** A public surface's size words, which it cannot read through a session. */
  sizeRules?: Pick<SpellingRules, "sizes"> | null;
  checkedIndices?: Set<number>;
  onCheckedIndicesChange?: (indices: Set<number>) => void;
};

const isHeading = (line: IngredientLike) => line.ingredientName.trim().startsWith("#");

type ReadonlyIngredientsListContentProps = Omit<ReadonlyIngredientsListProps, "units"> & {
  formatUnitOnly: (unit: string | null | undefined, amount?: number | null | undefined) => string;
};

function ReadonlyIngredientsListContent({
  ingredients,
  systemUsed,
  interactive = false,
  formatUnitOnly,
  sizeRules,
  checkedIndices: controlledCheckedIndices,
  onCheckedIndicesChange,
}: ReadonlyIngredientsListContentProps) {
  const [uncontrolledChecked, setUncontrolledChecked] = useState<Set<number>>(() => new Set());
  const { mode } = useAmountDisplayPreference();

  const checked = controlledCheckedIndices ?? uncontrolledChecked;

  const toggle = (idx: number) => {
    if (!interactive) {
      return;
    }

    const next = toggled(checked, idx);

    if (onCheckedIndicesChange) {
      onCheckedIndicesChange(next);
    } else {
      setUncontrolledChecked(next);
    }
  };

  const rows = ingredients
    .filter((it) => it.systemUsed === systemUsed)
    .sort((a, b) => a.order - b.order);

  return (
    <ul>
      {rows.map((it, idx) => {
        if (isHeading(it)) {
          const headingText = it.ingredientName.trim().replace(/^#+\s*/, "");

          return (
            <li key={it.order} className="list-none pt-4 first:pt-0">
              <h3 className="text-accent pb-1.5 text-sm font-semibold">{headingText}</h3>
            </li>
          );
        }

        return (
          <IngredientLine
            key={it.order}
            amount={formatLineAmount(it.amount, it.amountMax, mode, it.unit)}
            icon={it.icon}
            idx={idx}
            ingredientId={it.ingredientId}
            ingredientName={it.ingredientName}
            size={sizeOfLine(it.ingredientName, sizeRules)}
            interactive={interactive}
            isChecked={checked.has(idx)}
            // A hairline parts two rows; none touches a group heading.
            ruled={idx > 0 && !isHeading(rows[idx - 1]!)}
            unit={it.unit ? formatUnitOnly(it.unit, pluralAmount(it)) : ""}
            onToggle={toggle}
          />
        );
      })}
    </ul>
  );
}

/** One line of the list: amount, unit and name, wrapping as one line of text.
 * Its own component, so a servings change re-renders the text. */
function IngredientLine({
  ingredientName,
  ingredientId,
  icon,
  amount,
  unit,
  size,
  idx,
  isChecked,
  interactive,
  ruled,
  onToggle,
}: {
  ingredientName: string;
  ingredientId?: string | null;
  icon?: string | null;
  amount: string;
  unit: string;
  size: ReturnType<typeof sizeOfLine>;
  idx: number;
  isChecked: boolean;
  interactive: boolean;
  ruled: boolean;
  onToggle: (idx: number) => void;
}) {
  const onKeyToggle = (e: React.KeyboardEvent) => {
    if (!interactive) {
      return;
    }

    if ((e.target as HTMLElement | null)?.closest("[data-ingredient-checkbox]")) {
      return;
    }

    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      onToggle(idx);
    }
  };

  const onRowClick = (e: React.MouseEvent) => {
    if ((e.target as HTMLElement | null)?.closest("[data-ingredient-checkbox]")) {
      return;
    }

    onToggle(idx);
  };

  const done = interactive && isChecked;
  const amountClass = `font-bold ${done ? "text-muted" : "text-accent"}`;

  return (
    <li className={ruled ? "border-border border-t" : undefined}>
      <div
        aria-pressed={interactive ? isChecked : undefined}
        className={`flex items-center gap-2.5 py-2.5 ${
          interactive
            ? "focus-visible:ring-focus cursor-pointer rounded-sm select-none focus-visible:ring-2 focus-visible:outline-none"
            : ""
        }`}
        role={interactive ? "button" : undefined}
        tabIndex={interactive ? 0 : undefined}
        onClick={onRowClick}
        onKeyDown={onKeyToggle}
      >
        {interactive ? (
          <span data-ingredient-checkbox className="flex shrink-0">
            <RoundCheckbox
              aria-label={ingredientName}
              isSelected={isChecked}
              size="md"
              onChange={() => onToggle(idx)}
            />
          </span>
        ) : (
          <span className="bg-surface-secondary block h-2.5 w-2.5 shrink-0 rounded-full" />
        )}

        {/* A line that names no food ("200 g" alone) gets no icon, like a heading. */}
        {namesNoFood(ingredientName) ? null : (
          <IngredientIcon
            className={done ? "opacity-50" : undefined}
            ingredientId={ingredientId}
            src={icon}
          />
        )}

        <div
          className={`flex min-w-0 flex-1 flex-wrap items-baseline gap-x-1.5 text-base leading-snug wrap-break-word motion-safe:transition-opacity motion-safe:duration-200 ${
            done ? "text-muted line-through opacity-60" : ""
          }`}
        >
          {/* Servings and unit conversions both rewrite this in place, so it moves rather than blinks. */}
          {amount === "" ? null : <AnimatedNumber className={amountClass} value={amount} />}
          {unit ? (
            <span data-slot="ingredient-unit">
              <span className={amountClass}>{unit}</span>
            </span>
          ) : null}
          <span>
            {size && !size.joined && (
              <span data-slot="ingredient-size" className={amountClass}>
                {size.size}
              </span>
            )}
            {size && !size.joined && " "}
            {size?.joined && (
              <span data-slot="ingredient-size" className={amountClass}>
                {size.size}
              </span>
            )}
            <SmartMarkdownRenderer disableLinks={done} text={size ? size.rest : ingredientName} />
          </span>
        </div>
      </div>
    </li>
  );
}

function ReadonlyIngredientsListWithConfiguredUnits({
  units,
  ...props
}: ReadonlyIngredientsListProps & { units: UnitsMap }) {
  const locale = useLocale();
  const [unitStyle] = useDevicePreference("unitStyle");
  const { formatUnitOnly } = createUnitFormatter({ locale, units, unitStyle });

  return <ReadonlyIngredientsListContent {...props} formatUnitOnly={formatUnitOnly} />;
}

function ReadonlyIngredientsListWithUserUnits(
  props: Omit<ReadonlyIngredientsListProps, "units" | "sizeRules">
) {
  const { formatUnitOnly } = useUnitFormatter();
  const sizeRules = useLoadedSpellingRules();

  return (
    <ReadonlyIngredientsListContent
      {...props}
      formatUnitOnly={formatUnitOnly}
      sizeRules={sizeRules}
    />
  );
}

export function ReadonlyIngredientsList(props: ReadonlyIngredientsListProps) {
  if (props.units) {
    return <ReadonlyIngredientsListWithConfiguredUnits {...props} units={props.units} />;
  }

  return <ReadonlyIngredientsListWithUserUnits {...props} />;
}
