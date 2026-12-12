import type { ComponentRef, ReactNode } from "react";
import React, { useRef, useState } from "react";
import { View } from "react-native";
import { Segmented } from "@/components/segmented";
import { useText } from "@/lib/i18n/use-text";

import type { RecipeTab } from "@norish/shared-react/recipes";
import { usePageSectionContent, usePickedTab, useRecipeTabs } from "@norish/shared-react/recipes";

import { recipeCards } from "../utils/recipe-cards";
import { RecipeSection } from "./recipe-sections";
import { TabShownContext } from "./tab-shown";

/** The page's tabs, less Ingredients when drawn `apart`; a panel mounts when first shown and stays.
 * `arrange` places the switch with the panels (null when none) and the Ingredients panel. */
export function RecipeTabs({
  shared,
  apart = false,
  onSwitch,
  arrange,
}: {
  shared: boolean;
  apart?: boolean;
  onSwitch: (switchView: ComponentRef<typeof View>) => void;
  arrange: (tabs: ReactNode, ingredients: ReactNode, ingredientsShown: boolean) => ReactNode;
}) {
  const text = useText();
  // The iPhone's header still draws categories and tags, so they make no Info tab.
  const content = { ...usePageSectionContent(), categories: false, tags: false };
  const all = useRecipeTabs({ shared, content });
  const tabs = all.filter((tab) => !apart || tab.key !== "ingredients");
  // The pick spans every tab, so Ingredients picked closed is picked again after an unfold.
  const [picked, setPicked] = usePickedTab(all);
  const selected = tabs.some(({ key }) => key === picked) ? picked : tabs[0]?.key;
  const others = all.filter(({ key }) => key !== "ingredients");
  const switchRef = useRef<ComponentRef<typeof View>>(null);
  const shows = (key: string) => key === selected || (apart && key === "ingredients");
  // Every tab that has been shown; its panel stays mounted.
  const [visited, setVisited] = useState<readonly string[]>([]);
  const fresh = all.filter(({ key }) => shows(key) && !visited.includes(key));

  if (fresh.length > 0) setVisited([...visited, ...fresh.map(({ key }) => key)]);

  const panel = ({ key, sections }: RecipeTab) => (
    <View key={key} className={shows(key) ? "gap-4" : "hidden"} testID={`recipe-panel-${key}`}>
      <TabShownContext value={shows(key)}>
        {visited.includes(key)
          ? recipeCards(sections.flatMap(({ fields }) => fields)).map((name) => (
              <RecipeSection key={name} name={name} />
            ))
          : null}
      </TabShownContext>
    </View>
  );
  const ingredients = all.find(({ key }) => key === "ingredients");

  return arrange(
    others.length > 0 ? (
      <>
        {tabs.length > 1 ? (
          <View ref={switchRef} collapsable={false}>
            <Segmented
              segments={tabs.map(({ key }) => ({
                value: key,
                label: text(`recipes.detail.${key}`),
                testID: `recipe-tab-${key}`,
              }))}
              tabsLabel={text("recipes.detail.sections")}
              testID="recipe-tabs"
              value={selected}
              onChange={(key) => {
                setPicked(key);
                if (switchRef.current) onSwitch(switchRef.current);
              }}
            />
          </View>
        ) : null}
        {others.map(panel)}
      </>
    ) : null,
    ingredients ? panel(ingredients) : null,
    ingredients !== undefined && shows("ingredients")
  );
}
