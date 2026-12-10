"use client";

import type { PillMenuItemProps } from "@/components/shared/pill-menu-item";
import { useState } from "react";
import { PillMenuItem } from "@/components/shared/pill-menu-item";
import {
  AdjustmentsHorizontalIcon,
  ArrowsRightLeftIcon,
  CalculatorIcon,
  SparklesIcon,
} from "@heroicons/react/20/solid";
import { Button, Dropdown } from "@heroui/react";
import { useTranslations } from "next-intl";

import { useAmountDisplayPreference, useSystemConversion } from "@norish/shared-react/recipes";
import { cssAIGradientText, cssAIIconColor } from "@norish/web/config/css-tokens";

export type OptionItem = Omit<PillMenuItemProps, "id"> & { key: string };

/**
 * The two things a reader changes about the ingredients themselves: whether
 * amounts read as fractions or decimals, and which measurement system they
 * are in.
 *
 * They live on the Ingredients card rather than in the page's `⋯` menu
 * because that is what they act on — a reader looking at "1½ cups" and
 * wanting "1.5" looks at the list, not at the page. The card header has room
 * for exactly one control beside the title, so both fold into one menu.
 */
export default function IngredientsOptionsMenu() {
  const conversion = useSystemConversion();
  const tConvert = useTranslations("recipes.convert");
  const items: OptionItem[] = [useAmountDisplayOption()];

  // The system the recipe is already in is not somewhere to convert to, so
  // only the reachable ones are drawn; with AI it is, since AI writes it again.
  if (conversion.isAvailable) {
    for (const option of conversion.options) {
      if (!option.withAI && option.system === conversion.currentSystem) continue;

      items.push({
        key: `convert-${option.key}`,
        label: tConvert(option.labelKey),
        icon: option.withAI ? (
          <SparklesIcon className="size-5" />
        ) : (
          <ArrowsRightLeftIcon className="size-5" />
        ),
        onPress: () => conversion.convertTo(option),
        labelClassName: option.withAI ? cssAIGradientText : "",
        iconClassName: option.withAI ? cssAIIconColor : "text-muted",
        description: conversion.isConverting
          ? tConvert("converting")
          : option.isOriginal
            ? tConvert("original")
            : undefined,
        isDisabled: conversion.isConverting,
      });
    }
  }

  return <IngredientOptionsButton items={items} />;
}

/** The fractions or decimals choice, as one of the options. */
export function useAmountDisplayOption(): OptionItem {
  const { mode, toggleMode } = useAmountDisplayPreference();
  const t = useTranslations("recipes.detail");

  return {
    key: "amount-display",
    label: mode === "fraction" ? t("switchToDecimal") : t("switchToFraction"),
    // A solid icon like the others in the menu: a text glyph at this size reads
    // as a different weight and never lines up with them.
    icon: <CalculatorIcon className="size-5" />,
    onPress: toggleMode,
  };
}

/** The header's options button and its menu, for the page and a share link. */
export function IngredientOptionsButton({ items }: { items: OptionItem[] }) {
  const [isOpen, setIsOpen] = useState(false);
  const t = useTranslations("recipes.detail");

  return (
    <Dropdown isOpen={isOpen} onOpenChange={setIsOpen}>
      {/* Sized exactly as the stepper beside it: three controls in one header
          that are almost the same size read as a mistake. */}
      <Button
        isIconOnly
        aria-label={t("ingredientOptions")}
        className="bg-surface-secondary text-muted"
        size="sm"
        variant="tertiary"
      >
        <AdjustmentsHorizontalIcon className="size-4" />
      </Button>

      <Dropdown.Popover className="bg-overlay z-[500]">
        <Dropdown.Menu aria-label={t("ingredientOptions")} items={items}>
          {(item: OptionItem) => (
            <PillMenuItem
              description={item.description}
              icon={item.icon}
              iconClassName={item.iconClassName}
              id={item.key}
              isDisabled={item.isDisabled}
              label={item.label}
              labelClassName={item.labelClassName}
              onPress={() => {
                setIsOpen(false);
                item.onPress();
              }}
            />
          )}
        </Dropdown.Menu>
      </Dropdown.Popover>
    </Dropdown>
  );
}
