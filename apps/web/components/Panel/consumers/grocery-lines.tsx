"use client";

import type { ReactNode } from "react";
import { IngredientIcon } from "@/components/ingredients/ingredient-icon";
import { OnTheListMark } from "@/components/ingredients/on-the-list-mark";
import { PantryStockLines } from "@/components/Panel/consumers/pantry-stock-lines";
import { isCheckboxEvent, RoundCheckbox } from "@/components/round-checkbox";
import { IconActionButton } from "@/components/shared/action-button";
import { useUnitFormatter } from "@/hooks/use-unit-formatter";
import { ArchiveBoxArrowDownIcon, ChevronDownIcon } from "@heroicons/react/16/solid";
import { Button, Input } from "@heroui/react";
import { useTranslations } from "next-intl";

import type { MealLine, TickState } from "@norish/shared-react/groceries";
import { useLineDraft } from "@norish/shared-react/groceries";
import { formatEditableIngredient } from "@norish/shared/lib/grocery-lines";

/** Between a food's lines and a meal's: the ground an opened row stands on. */
export const OPENED_ROW_CLASS = "bg-surface-secondary/30";

type LinesCardProps = {
  name: string;
  /** How many of its rows are ticked; none while they load. */
  count?: { selected: number; total: number };
  /** Ticks every row, or unticks them once all are. */
  toggleAll?: { isAll: boolean; onPress: () => void; testId?: string };
  className?: string;
  children: ReactNode;
  "data-testid"?: string;
};

/**
 * One section of an add-to-groceries panel, drawn as a Store's card on the groceries page: a
 * heading bar with its name and how many of its rows are ticked, and select-all where the Store's
 * kebab would be, then its rows.
 */
export function LinesCard({
  name,
  count,
  toggleAll,
  className = "shadow-surface",
  children,
  "data-testid": testId,
}: LinesCardProps) {
  const t = useTranslations("groceries.panel");
  const tActions = useTranslations("common.actions");

  return (
    <div
      className={`border-border bg-surface shrink-0 overflow-hidden rounded-xl border ${className}`}
      data-testid={testId}
    >
      <div className="bg-surface-secondary flex min-h-12 items-center gap-2.5 py-2 pr-3 pl-4">
        <span className="shrink-0 font-semibold">{name}</span>
        {count ? (
          <span className="text-muted min-w-0 truncate text-sm tabular-nums">
            {t("selectedCount", count)}
          </span>
        ) : null}
        {toggleAll ? (
          <Button
            className="ml-auto shrink-0"
            data-testid={toggleAll.testId}
            size="sm"
            variant="tertiary"
            onPress={toggleAll.onPress}
          >
            {toggleAll.isAll ? tActions("deselectAll") : tActions("selectAll")}
          </Button>
        ) : null}
      </div>
      <div className="divide-border divide-y">{children}</div>
    </div>
  );
}

/** A row pressed to be edited is typed in at once. */
const focusOnMount = (input: HTMLInputElement | null) => input?.focus();

type LineRowProps = Pick<MealLine, "name" | "amount" | "unit" | "ingredientId" | "stock"> & {
  /** Two for an amount several lines add up to. */
  decimals?: 1 | 2;
  ticked: TickState;
  onToggle: () => void;
  /** The line a rewritten text is for: a food's row may show another by the time it is submitted. */
  lineId: string;
  /** Reads a line's text as the member rewrote it, a press on the row opening it. */
  onEdit: (lineId: string, text: string) => void;
  /** Instead of the text, a press opens and closes what the row holds. */
  expand?: { isOpen: boolean; onPress: () => void };
  /** Under the name: whose line it is. */
  detail?: ReactNode;
  /** Keeps a line to buy in the Pantry; none for a food already there. */
  onKeep?: () => void;
  isOnTheList: boolean;
};

/**
 * One food, to buy or in the Pantry alike, drawn as a row of the groceries page: the tick first,
 * the food's icon, then the amount and the name on one line. A line to buy can be kept from here;
 * a kept line whose food is already on the list says so, so it is not bought twice.
 */
export function LineRow({
  name,
  amount,
  decimals,
  unit,
  ingredientId,
  stock,
  ticked,
  onToggle,
  lineId,
  onEdit,
  expand,
  detail,
  onKeep,
  isOnTheList,
}: LineRowProps) {
  const tPantry = useTranslations("groceries.pantry");
  const { formatAmountUnit, formatUnitOnly } = useUnitFormatter();
  const amountDisplay = formatAmountUnit(amount, unit, decimals);
  const text = formatEditableIngredient({ name, amount, unit }, formatUnitOnly);
  const { draft, open, write, submit, cancel } = useLineDraft(lineId, text, onEdit);
  const press = () => (expand ? expand.onPress() : open());

  return (
    <div
      aria-expanded={expand?.isOpen}
      className="flex min-h-12 cursor-pointer items-center gap-3 px-4 py-3"
      role="button"
      tabIndex={0}
      onClick={(e) => draft === null && !isCheckboxEvent(e) && press()}
      onKeyDown={(e) => {
        if ((e.key === "Enter" || e.key === " ") && draft === null && !isCheckboxEvent(e)) {
          e.preventDefault();
          press();
        }
      }}
    >
      <RoundCheckbox
        aria-label={name}
        isIndeterminate={ticked === "some"}
        isSelected={ticked === "all"}
        size="lg"
        onChange={onToggle}
      />
      {/* As on the list, decoration a phone's row has no room for. */}
      <IngredientIcon className="max-sm:hidden" ingredientId={ingredientId} />
      {draft === null ? (
        <span className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-1.5">
          {amountDisplay && (
            <span className="text-accent shrink-0 font-medium">{amountDisplay}</span>
          )}
          <span className="text-foreground min-w-0 text-base break-words">{name}</span>
          {detail}
          {stock.length > 0 ? <PantryStockLines entries={stock} /> : null}
        </span>
      ) : (
        <Input
          ref={focusOnMount}
          aria-label={name}
          className="min-w-0 flex-1 text-base"
          style={{ fontSize: "16px" }}
          value={draft}
          onBlur={submit}
          onChange={(e) => write(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") submit();
            if (e.key === "Escape") cancel();
          }}
        />
      )}
      {isOnTheList && !onKeep ? <OnTheListMark /> : null}
      {expand ? <RowChevron isOpen={expand.isOpen} /> : null}
      {/* A press here is its own (React Aria stops it reaching the row). */}
      {onKeep ? (
        <IconActionButton
          action="add"
          className="shrink-0"
          icon={ArchiveBoxArrowDownIcon}
          label={tPantry("add")}
          size="sm"
          variant="tertiary"
          onPress={onKeep}
        />
      ) : null}
    </div>
  );
}

/** At a row's end: whether it is open. The row itself is the button. */
export function RowChevron({ isOpen }: { isOpen: boolean }) {
  return (
    <ChevronDownIcon
      aria-hidden
      className={`text-muted size-4 shrink-0 transition-transform motion-reduce:transition-none ${isOpen ? "rotate-180" : ""}`}
    />
  );
}
