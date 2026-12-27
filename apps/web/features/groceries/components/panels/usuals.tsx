"use client";

import { IngredientIcon } from "@/components/ingredients/ingredient-icon";
import { IconActionButton } from "@/components/shared/action-button";
import { ListBulletIcon } from "@heroicons/react/16/solid";
import { Button, Chip } from "@heroui/react";
import { useTranslations } from "next-intl";

import type { Usual } from "@norish/shared-react/groceries";
import { useNamedFoodIcons } from "@norish/shared-react/ingredients";

/** The usuals in one scrolling row, ending in the button that lists them all. */
export function UsualsRow({
  usuals,
  onAdd,
  onShowAll,
}: {
  usuals: readonly Usual[];
  onAdd: (name: string) => void;
  onShowAll: () => void;
}) {
  const t = useTranslations("groceries.usuals");
  const foods = useNamedFoodIcons(usuals.map(({ name }) => name));

  return (
    <div className="flex items-center gap-2">
      <div
        aria-label={t("title")}
        className="scrollbar-hide flex min-w-0 flex-1 gap-2 overflow-x-auto"
        role="group"
      >
        {usuals.map(({ name }) => (
          <Button
            key={name}
            aria-label={t("add", { name })}
            className="shrink-0"
            size="sm"
            variant="tertiary"
            onPress={() => onAdd(name)}
          >
            <IngredientIcon ingredientId={foods.get(name)} size="chip" />
            {name}
          </Button>
        ))}
      </div>
      <IconActionButton
        action="add"
        className="shrink-0"
        icon={ListBulletIcon}
        label={t("showAll")}
        size="sm"
        variant="tertiary"
        onPress={onShowAll}
      />
    </div>
  );
}

/** Every usual as a row; one tapped says it is in groceries. */
export function UsualsList({
  usuals,
  onAdd,
}: {
  usuals: readonly Usual[];
  onAdd: (name: string) => void;
}) {
  const t = useTranslations("groceries");
  const foods = useNamedFoodIcons(usuals.map(({ name }) => name));

  return (
    <ul aria-label={t("usuals.title")} className="divide-border divide-y">
      {usuals.map(({ name, onList }) => (
        <li key={name} className="flex min-h-12 shrink-0 items-center gap-3">
          <IngredientIcon placeholder ingredientId={foods.get(name)} />
          <span className="min-w-0 flex-1 break-words">{name}</span>
          {onList ? (
            <Chip size="sm" variant="soft">
              {t("pantry.onTheList")}
            </Chip>
          ) : (
            <IconActionButton
              action="add"
              label={t("usuals.add", { name })}
              size="sm"
              variant="tertiary"
              onPress={() => onAdd(name)}
            />
          )}
        </li>
      ))}
    </ul>
  );
}
