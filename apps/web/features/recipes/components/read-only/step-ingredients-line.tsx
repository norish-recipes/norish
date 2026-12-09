"use client";

import { useState } from "react";
import { IngredientIcon } from "@/components/ingredients/ingredient-icon";
import { useUnitFormatter } from "@/hooks/use-unit-formatter";
import { ChevronDownIcon } from "@heroicons/react/16/solid";
import { useLocale, useTranslations } from "next-intl";

import type { UnitsMap } from "@norish/config/zod/server-config";
import type { StepIngredientRefLike } from "@norish/shared/lib/step-ingredients";
import { useListHasIcon } from "@norish/shared-react/ingredients";
import { useDevicePreference, useHiddenItemVisibility } from "@norish/shared-react/reader";
import {
  collapsedStepIngredients,
  nameAndNote,
  stepIngredientItems,
  useAmountDisplayPreference,
} from "@norish/shared-react/recipes";
import { formatAmount } from "@norish/shared/lib/format-amount";
import { createUnitFormatter } from "@norish/shared/lib/unit-localization";

type IngredientLike = {
  ingredientName: string;
  amount?: number | string | null;
  unit?: string | null;
  systemUsed: string;
  order: number;
  /** The line's food, whose icon the line shows. */
  ingredientId?: string | null;
  /** The icon's address outright, where the surface has no ids. */
  icon?: string | null;
};

type StepIngredientsLineProps = {
  refs: StepIngredientRefLike[];
  ingredients: IngredientLike[];
  systemUsed: string;
  /** Public surfaces pass their shared unit config; private ones omit it. */
  units?: UnitsMap;
};

type StepIngredientsLineContentProps = Omit<StepIngredientsLineProps, "units"> & {
  formatUnitOnly: (unit: string | null | undefined, amount?: number | null | undefined) => string;
};

type StepItem = ReturnType<typeof stepIngredientItems<IngredientLike>>[number];

/** The collapsed line's stacked icons; nothing at all when no food shows one, so the names start
 * at the line's edge. */
function IconStack({ items }: { items: StepItem[] }) {
  const named = items.filter((item) => item.named);
  const stated = named.some((item) => item.line.icon);
  const ids = named.flatMap((item) =>
    item.line.icon === undefined && item.line.ingredientId ? [item.line.ingredientId] : []
  );

  if (!stated && ids.length === 0) return null;

  return <ReadIconStack ids={ids} items={named} stated={stated} />;
}

function ReadIconStack({
  ids,
  items,
  stated,
}: {
  ids: string[];
  items: StepItem[];
  stated: boolean;
}) {
  const read = useListHasIcon(ids);

  if (!stated && !read) return null;

  return (
    <span aria-hidden className="flex shrink-0">
      {items.map((item) => (
        <IngredientIcon
          key={item.ingredientOrder}
          className="bg-surface ring-surface -ms-1.5 rounded-full ring-2 first:ms-0"
          ingredientId={item.line.ingredientId}
          size="chip"
          src={item.line.icon}
        />
      ))}
    </span>
  );
}

/**
 * A step's Step Ingredients as one muted line under it: their icons stacked and up to three
 * names, with "+N" for the rest. It opens in place to every line with its derived amount.
 */
function StepIngredientsLineContent({
  refs,
  ingredients,
  systemUsed,
  formatUnitOnly,
}: StepIngredientsLineContentProps) {
  const t = useTranslations("recipes.detail");
  const { mode } = useAmountDisplayPreference();
  const [open, setOpen] = useState(false);
  const resolved = stepIngredientItems(refs, ingredients, systemUsed);
  const { shown, more } = collapsedStepIngredients(resolved);
  const { showIngredientIcons } = useHiddenItemVisibility();

  if (resolved.length === 0) return null;

  const icon = (item: (typeof resolved)[number], size: "chip" | "line", className?: string) =>
    item.named ? (
      <IngredientIcon
        className={className}
        ingredientId={item.line.ingredientId}
        size={size}
        src={item.line.icon}
      />
    ) : null;

  return (
    <div className="@container text-sm" data-testid="step-ingredients">
      <button
        aria-expanded={open}
        className="text-muted hover:text-foreground focus-visible:ring-focus flex min-h-8 max-w-full items-center gap-2 rounded-sm text-start transition-colors focus-visible:ring-2 focus-visible:outline-none"
        type="button"
        onClick={(event) => {
          // The step row toggles done on a click; this one only opens the lines.
          event.stopPropagation();
          setOpen((wasOpen) => !wasOpen);
        }}
      >
        {open ? (
          <span className="text-foreground font-semibold">
            {t("stepIngredients", { count: resolved.length })}
          </span>
        ) : (
          <>
            {showIngredientIcons && <IconStack items={shown} />}
            <span className="min-w-0 truncate">
              {shown.length > 0
                ? shown.map((item) => nameAndNote(item.name).name).join(", ")
                : t("stepIngredients", { count: resolved.length })}
            </span>
            {more > 0 && <span className="text-foreground shrink-0 font-semibold">+{more}</span>}
          </>
        )}
        <ChevronDownIcon
          aria-hidden
          className={`size-4 shrink-0 motion-safe:transition-transform ${open ? "rotate-180" : ""}`}
        />
      </button>

      {open && (
        <ul className="mt-1 grid grid-cols-1 gap-x-5 @md:grid-cols-2">
          {resolved.map((item) => {
            const amount = item.amount != null ? formatAmount(item.amount, mode, item.unit) : "";
            const unit = item.unit ? formatUnitOnly(item.unit, item.amount) : "";

            return (
              <li key={item.ingredientOrder} className="flex min-w-0 items-center gap-2.5 py-1">
                {icon(item, "line", "md:size-6")}
                <span className="min-w-0 text-base">
                  {amount && <span className="font-bold">{amount}</span>}
                  {amount && " "}
                  {unit && <span className="text-accent font-bold">{unit}</span>}
                  {unit && " "}
                  {item.name}
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

function StepIngredientsLineWithConfiguredUnits(
  props: StepIngredientsLineProps & { units: UnitsMap }
) {
  const locale = useLocale();
  const [unitStyle] = useDevicePreference("unitStyle");
  const { formatUnitOnly } = createUnitFormatter({ locale, units: props.units, unitStyle });

  return <StepIngredientsLineContent {...props} formatUnitOnly={formatUnitOnly} />;
}

function StepIngredientsLineWithUserUnits(props: Omit<StepIngredientsLineProps, "units">) {
  const { formatUnitOnly } = useUnitFormatter();

  return <StepIngredientsLineContent {...props} formatUnitOnly={formatUnitOnly} />;
}

export function StepIngredientsLine(props: StepIngredientsLineProps) {
  if (props.units) {
    return <StepIngredientsLineWithConfiguredUnits {...props} units={props.units} />;
  }

  return <StepIngredientsLineWithUserUnits {...props} />;
}
