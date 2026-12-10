"use client";

import type { OptionItem } from "@/features/recipes/components/page/ingredients-options-menu";
import {
  IngredientOptionsButton,
  useAmountDisplayOption,
} from "@/features/recipes/components/page/ingredients-options-menu";
import AmountDisplayToggle from "@/features/recipes/components/read-only/amount-display-toggle";
import { WHEN_NARROW, WHEN_WIDE } from "@/features/recipes/components/read-only/section-frame";
import {
  useSharePageStore,
  useShareServings,
  useShareSystem,
  useShareSystems,
} from "@/features/recipes/lib/share-page-store";
import { ArrowsRightLeftIcon } from "@heroicons/react/20/solid";
import { useTranslations } from "next-intl";

import { ShareServingsControl } from "./share-servings-control";
import { ShareSystemSwitcher } from "./share-system-switcher";

export function ShareRecipeControls() {
  const servings = useShareServings();
  const system = useShareSystem();
  const systems = useShareSystems();
  const setServings = useSharePageStore((state) => state.setServings);
  const setSystem = useSharePageStore((state) => state.setSystem);
  const t = useTranslations("recipes.convert");
  const options: OptionItem[] = [
    useAmountDisplayOption(),
    ...systems
      .filter((other) => other !== system)
      .map((other) => ({
        key: `convert-${other}`,
        label: other === "metric" ? t("toMetric") : t("toUS"),
        icon: <ArrowsRightLeftIcon className="size-5" />,
        onPress: () => setSystem(other),
      })),
  ];

  return (
    <>
      <span className={WHEN_WIDE}>
        <AmountDisplayToggle />
      </span>
      <ShareServingsControl servings={servings} onChange={setServings} />
      <span className={WHEN_WIDE}>
        <ShareSystemSwitcher
          activeSystem={system}
          availableSystems={systems}
          onChange={setSystem}
        />
      </span>
      <span className={WHEN_NARROW}>
        <IngredientOptionsButton items={options} />
      </span>
    </>
  );
}
