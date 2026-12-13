"use client";

import type { RefObject } from "react";
import { useLayoutEffect, useRef, useState } from "react";
import { IngredientIcon } from "@/components/ingredients/ingredient-icon";
import { usePrefersReducedMotion } from "@/hooks/use-prefers-reduced-motion";
import { useUnitFormatter } from "@/hooks/use-unit-formatter";
import { ChevronDownIcon } from "@heroicons/react/16/solid";
import { AnimatePresence, motion } from "motion/react";
import { useLocale, useTranslations } from "next-intl";

import type { UnitsMap } from "@norish/config/zod/server-config";
import type { StepIngredientRefLike } from "@norish/shared/lib/step-ingredients";
import { useListHasIcon } from "@norish/shared-react/ingredients";
import { useDevicePreference, useHiddenItemVisibility } from "@norish/shared-react/reader";
import {
  collapsedStepIngredients,
  fittedNameCount,
  stepIngredientItems,
  stepLineWidth,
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
  className?: string;
};

type StepIngredientsLineContentProps = Omit<StepIngredientsLineProps, "units"> & {
  formatUnitOnly: (unit: string | null | undefined, amount?: number | null | undefined) => string;
};

type StepItem = ReturnType<typeof stepIngredientItems<IngredientLike>>[number];

/** The stack's icons overlap by this, matching `-ms-1.5`. */
const ICON_OVERLAP = 6;
const CHEVRON = 16;

/** What a name past the fitted count is drawn as: out of the line, still measurable. */
const LEFT_OUT = "invisible absolute";

/** How many names fit the step's width, measured from the line's own parts; every name until it
 * has a width, so the server and the first client render agree. */
function useFittedCount(
  line: RefObject<HTMLElement | null>,
  total: number,
  // What changes the line's parts without resizing anything observed.
  names: string,
  icons: boolean
) {
  const [count, setCount] = useState<number | null>(null);

  useLayoutEffect(() => {
    const row = line.current;
    // Not a ref of the parent's: those attach after this effect has run.
    const root = row?.closest<HTMLElement>("[data-slot='step-ingredients']");
    if (!root || !row) return;

    const measure = () => {
      // No width inside a hidden tab; the observer calls again once it shows.
      if (root.clientWidth === 0) return;

      const widths = (part: string) =>
        [...row.querySelectorAll<HTMLElement>(`[data-fit="${part}"]`)].map(
          (node) => node.offsetWidth
        );
      const names = widths("name");
      const icons = widths("icon");
      const [separator = 0] = widths("separator");
      const [more = 0] = widths("more");
      const gap = parseFloat(getComputedStyle(row).columnGap) || 0;
      const widthOf = (shown: number) =>
        stepLineWidth({
          icons: icons.slice(0, shown),
          overlap: ICON_OVERLAP,
          gap,
          // offsetWidth rounds, so each name gets a pixel of slack.
          names:
            names.slice(0, shown).reduce((sum, width) => sum + width + 1, 0) +
            separator * (shown - 1),
          more: shown < total ? more : null,
        });

      setCount(fittedNameCount(names.length, root.clientWidth - gap - CHEVRON, widthOf));
    };

    measure();

    const observer = new ResizeObserver(measure);

    observer.observe(root);
    observer.observe(row);

    // Icons arrive after the names, and a line already full keeps its own width.
    const stack = row.querySelector("[data-fit-stack]");

    if (stack) observer.observe(stack);

    return () => observer.disconnect();
  }, [line, total, names, icons]);

  return count;
}

/** The stacked icons of the named foods, one slot per name so each can be measured; nothing at
 * all when no food shows one, so the names start at the line's edge. */
function IconStack({ items, count }: { items: StepItem[]; count: number }) {
  const named = items.filter((item) => item.named);
  const stated = named.some((item) => item.line.icon);
  const ids = named.flatMap((item) =>
    item.line.icon === undefined && item.line.ingredientId ? [item.line.ingredientId] : []
  );

  if (!stated && ids.length === 0) return null;

  return <ReadIconStack count={count} ids={ids} items={items} stated={stated} />;
}

function ReadIconStack({
  ids,
  items,
  count,
  stated,
}: {
  ids: string[];
  items: StepItem[];
  count: number;
  stated: boolean;
}) {
  const read = useListHasIcon(ids);

  if (!stated && !read) return null;

  return (
    <span aria-hidden className="flex shrink-0 ps-1.5">
      {items.map((item, index) => (
        <span
          key={item.ingredientOrder}
          className={`-ms-1.5 flex empty:hidden ${index < count ? "" : LEFT_OUT}`}
          data-fit="icon"
        >
          {item.named && (
            <IngredientIcon
              className="bg-surface ring-surface rounded-full ring-2"
              ingredientId={item.line.ingredientId}
              size="chip"
              src={item.line.icon}
            />
          )}
        </span>
      ))}
    </span>
  );
}

/** The closed line: icons, as many whole names as fit, then "+N" for the rest. */
function CollapsedLine({ items }: { items: StepItem[] }) {
  const t = useTranslations("recipes.detail");
  const line = useRef<HTMLSpanElement>(null);
  const { shown: named } = collapsedStepIngredients(items);
  const { showIngredientIcons } = useHiddenItemVisibility();
  const names = named.map((item) => item.name);
  const fitted = useFittedCount(line, items.length, names.join("\n"), showIngredientIcons);
  const count = fitted ?? named.length;
  const { more } = collapsedStepIngredients(items, count);

  return (
    <span ref={line} className="relative flex min-w-0 flex-1 items-center gap-2 overflow-hidden">
      {showIngredientIcons && (
        <span className="flex shrink-0 empty:hidden" data-fit-stack>
          <IconStack count={count} items={named} />
        </span>
      )}
      <span className="min-w-0 truncate" data-slot="step-ingredient-names">
        {named.length > 0
          ? named.map((item, index) => (
              <span
                key={item.ingredientOrder}
                aria-hidden={index < count ? undefined : true}
                className={index < count ? undefined : LEFT_OUT}
              >
                <span data-fit="name">{names[index]}</span>
                {index < count - 1 && ", "}
              </span>
            ))
          : t("stepIngredients", { count: items.length })}
      </span>
      {more > 0 && (
        <span className="text-foreground shrink-0 font-semibold" data-slot="step-ingredients-more">
          +{more}
        </span>
      )}
      <span aria-hidden className={`${LEFT_OUT} whitespace-pre`} data-fit="separator">
        ,{" "}
      </span>
      <span aria-hidden className={`${LEFT_OUT} font-semibold`} data-fit="more">
        +{items.length}
      </span>
    </span>
  );
}

/** A step's Step Ingredients as one muted line under it: their icons stacked and as many names as
 * fit, with "+N" for the rest. The line stays as it is and folds open every line with its amount. */
function StepIngredientsLineContent({
  refs,
  ingredients,
  systemUsed,
  formatUnitOnly,
  className = "",
}: StepIngredientsLineContentProps) {
  const { mode } = useAmountDisplayPreference();
  const reduceMotion = usePrefersReducedMotion();
  const [open, setOpen] = useState(false);
  const resolved = stepIngredientItems(refs, ingredients, systemUsed);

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
    <div className={`text-sm ${className}`} data-slot="step-ingredients">
      <button
        aria-expanded={open}
        className="text-muted hover:text-foreground focus-visible:ring-focus flex min-h-8 w-full items-center gap-2 rounded-sm text-start transition-colors focus-visible:ring-2 focus-visible:outline-none"
        type="button"
        onClick={(event) => {
          // The step row toggles done on a click; this one only opens the lines.
          event.stopPropagation();
          setOpen((wasOpen) => !wasOpen);
        }}
      >
        <CollapsedLine items={resolved} />
        <ChevronDownIcon
          aria-hidden
          className={`size-4 shrink-0 motion-safe:transition-transform ${open ? "rotate-180" : ""}`}
        />
      </button>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            animate={{ height: "auto", opacity: 1 }}
            className="overflow-hidden"
            exit={{ height: 0, opacity: 0 }}
            initial={{ height: 0, opacity: 0 }}
            transition={{ duration: reduceMotion ? 0 : 0.2, ease: "easeOut" }}
          >
            <ul className="border-border divide-border mt-1 divide-y border-t">
              {resolved.map((item) => {
                const amount =
                  item.amount != null ? formatAmount(item.amount, mode, item.unit) : "";
                const unit = item.unit ? formatUnitOnly(item.unit, item.amount) : "";

                return (
                  <li key={item.ingredientOrder} className="flex min-w-0 items-center gap-2.5 py-2">
                    {icon(item, "line", "md:size-6")}
                    <span className="min-w-0 text-base">
                      {amount && <span className="text-accent font-bold">{amount}</span>}
                      {amount && " "}
                      {unit && <span className="text-accent font-bold">{unit}</span>}
                      {unit && " "}
                      {item.name}
                    </span>
                  </li>
                );
              })}
            </ul>
          </motion.div>
        )}
      </AnimatePresence>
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
