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
import { nameAndNote, useAmountDisplayPreference } from "@norish/shared-react/recipes";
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

  return (
    // Every row shares these columns, so amounts and units line up at the widest of each; the unit
    // column stops at the app's cap, and a longer unit wraps between its words.
    <ul className="grid grid-cols-[auto_auto_auto_fit-content(35%)_minmax(0,1fr)]">
      {ingredients
        .filter((it) => it.systemUsed === systemUsed)
        .sort((a, b) => a.order - b.order)
        .map((it, idx) => {
          const isHeading = it.ingredientName.trim().startsWith("#");

          if (isHeading) {
            const headingText = it.ingredientName.trim().replace(/^#+\s*/, "");

            return (
              <li key={it.order} className="border-border col-span-full list-none border-t">
                <h3 className="text-muted pt-4 pb-1.5 text-sm font-semibold">{headingText}</h3>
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
              unit={it.unit ? formatUnitOnly(it.unit, pluralAmount(it)) : ""}
              onToggle={toggle}
            />
          );
        })}
    </ul>
  );
}

/** One line of the list: amount, unit, then the name with its note on a muted second line.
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
  const { name, note } = nameAndNote(size ? size.rest : ingredientName);
  const unitClass = `font-bold ${done ? "text-muted" : "text-accent"}`;
  const amountClass = done ? "text-muted line-through opacity-60" : "";

  return (
    <li className="border-border col-span-full grid grid-cols-subgrid border-t">
      <div
        aria-pressed={interactive ? isChecked : undefined}
        className={`col-span-full grid grid-cols-subgrid items-center py-2.5 ${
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
          <span data-ingredient-checkbox className="pe-2.5">
            <RoundCheckbox
              aria-label={ingredientName}
              isSelected={isChecked}
              size="md"
              onChange={() => onToggle(idx)}
            />
          </span>
        ) : (
          <span className="pe-2.5">
            <span className="bg-surface-secondary block h-2.5 w-2.5 rounded-full" />
          </span>
        )}

        {/* A line that names no food ("200 g" alone) gets no icon, like a heading. */}
        <span className="flex pe-2 empty:pe-0">
          {namesNoFood(ingredientName) ? null : (
            <IngredientIcon
              className={done ? "opacity-50" : undefined}
              ingredientId={ingredientId}
              src={icon}
            />
          )}
        </span>

        <span
          className={`pe-2 text-end text-base font-bold whitespace-nowrap empty:pe-0 ${amountClass}`}
          data-slot="ingredient-amount"
        >
          {/* Servings and unit conversions both rewrite this in place, so it moves rather than blinks. */}
          {amount === "" ? null : <AnimatedNumber value={amount} />}
        </span>
        <span className={`pe-2 text-base empty:pe-0 ${amountClass}`} data-slot="ingredient-unit">
          {unit ? <span className={unitClass}>{unit}</span> : null}
        </span>

        <div
          className={`min-w-0 text-base leading-snug wrap-break-word motion-safe:transition-opacity motion-safe:duration-200 ${
            done ? "text-muted opacity-60" : ""
          }`}
          data-slot="ingredient-name"
        >
          <span className={done ? "line-through" : undefined}>
            {size && !size.joined && (
              <span data-slot="ingredient-size" className={unitClass}>
                {size.size}
              </span>
            )}
            {size && !size.joined && " "}
            <span>
              {size?.joined && (
                <span data-slot="ingredient-size" className={unitClass}>
                  {size.size}
                </span>
              )}
              <SmartMarkdownRenderer disableLinks={done} text={name} />
            </span>
          </span>
          {note && (
            <span className="text-muted block text-sm" data-testid="ingredient-note">
              <SmartMarkdownRenderer disableLinks={done} text={note} />
            </span>
          )}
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
