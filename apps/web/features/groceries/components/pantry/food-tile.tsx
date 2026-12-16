"use client";

import { IngredientIcon } from "@/components/ingredients/ingredient-icon";
import { CheckIcon, PlusIcon } from "@heroicons/react/16/solid";
import { Button } from "@heroui/react";
import { useTranslations } from "next-intl";

import type { ToAddFood } from "@norish/shared-react/groceries";

import { ON_GREY } from "./pantry-card";

/** A food's icon; one that is only a typed name has the placeholder. */
export function FoodIcon({ food }: { food: ToAddFood }) {
  return (
    <IngredientIcon
      placeholder
      {...(typeof food === "string" ? { src: null } : { ingredientId: food.ingredientId })}
    />
  );
}

/** How an Add screen's tiles lie inside a Panel: three across. */
export const PANEL_TILES = "grid grid-cols-3 gap-2";

/** A food to add, in the Pantry's card style: the tile opens its amount and date, its + puts it
 * on the "to add" list, and the check that replaces the + takes it off again. Without `onToggle`
 * it is a choice: one button that chooses its food, outlined and pressed while `added`. */
export function FoodTile({
  name,
  detail,
  icon,
  added = false,
  inPanel = true,
  onOpen,
  onToggle,
  ...data
}: {
  name: string;
  detail: string;
  icon: { ingredientId: string } | { src: string | null };
  added?: boolean;
  /** In a panel the tile is the fields' grey; on the page it is a card. */
  inPanel?: boolean;
  onOpen: () => void;
  onToggle?: () => void;
} & { [attribute: `data-${string}`]: string }) {
  const t = useTranslations("groceries.pantry");
  const chosen = !onToggle && added;

  return (
    <li
      className={`relative flex min-h-28 min-w-0 flex-col items-center rounded-2xl px-2 pt-4 pb-3 text-center ${inPanel ? "bg-default" : "bg-surface"} ${chosen ? "ring-accent ring-2" : ""}`}
      {...data}
    >
      <span className="flex h-9 items-center">
        <IngredientIcon placeholder {...icon} />
      </span>
      <button
        aria-label={onToggle ? t("addFoodWith", { name }) : name}
        aria-pressed={onToggle ? undefined : added}
        className="after:focus-visible:ring-accent mt-1.5 max-w-full cursor-[var(--cursor-interactive)] text-sm font-semibold break-words outline-none after:absolute after:inset-0 after:rounded-2xl after:focus-visible:ring-2"
        type="button"
        onClick={onOpen}
      >
        {name}
      </button>
      {detail ? <span className="text-muted max-w-full text-xs break-words">{detail}</span> : null}
      {onToggle ? (
        <Button
          isIconOnly
          aria-label={t(added ? "dontAdd" : "addFood", { name })}
          className={`text-accent absolute end-1.5 top-1.5 z-10 size-7 min-w-7 rounded-full ${inPanel ? ON_GREY : ""}`}
          data-added={added || undefined}
          size="sm"
          variant="tertiary"
          onPress={onToggle}
        >
          {added ? <CheckIcon className="size-4" /> : <PlusIcon className="size-4" />}
        </Button>
      ) : null}
    </li>
  );
}
