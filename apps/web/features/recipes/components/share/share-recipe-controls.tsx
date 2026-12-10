"use client";

import type { OptionItem } from "@/features/recipes/components/page/ingredients-options-menu";
import {
  IngredientOptionsButton,
  useAmountDisplayOption,
} from "@/features/recipes/components/page/ingredients-options-menu";
import AmountDisplayToggle from "@/features/recipes/components/read-only/amount-display-toggle";
import { IngredientControls } from "@/features/recipes/components/read-only/section-frame";
import {
  useSharePageStore,
  useShareServings,
  useShareSystem,
  useShareSystems,
} from "@/features/recipes/lib/share-page-store";
import { ArrowsRightLeftIcon } from "@heroicons/react/20/solid";
import { useTranslations } from "next-intl";

import type { DeviceKind } from "@norish/shared/contracts/zod/device-preferences";

import { ShareServingsControl } from "./share-servings-control";
import { ShareSystemSwitcher } from "./share-system-switcher";

export function ShareRecipeControls({ kind }: { kind: DeviceKind }) {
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
    <IngredientControls
      amounts={<AmountDisplayToggle />}
      kind={kind}
      options={<IngredientOptionsButton items={options} />}
      servings={<ShareServingsControl servings={servings} onChange={setServings} />}
      system={
        <ShareSystemSwitcher
          activeSystem={system}
          availableSystems={systems}
          onChange={setSystem}
        />
      }
    />
  );
}
