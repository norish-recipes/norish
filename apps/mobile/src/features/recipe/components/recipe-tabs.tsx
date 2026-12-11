import type { ComponentRef } from "react";
import React, { useRef, useState } from "react";
import { View } from "react-native";
import { Segmented } from "@/components/segmented";
import { useText } from "@/lib/i18n/use-text";

import { usePageSectionContent, usePickedTab, useRecipeTabs } from "@norish/shared-react/recipes";

import { RecipeSection } from "./recipe-sections";
import { TabShownContext } from "./tab-shown";

/** The page's tabs, less Ingredients when the page draws it `apart`; one tab draws no switch. A
 * panel mounts when first picked and stays, so a ticked row or a done step outlives a switch. */
export function RecipeTabs({
  shared,
  apart = false,
  onSwitch,
}: {
  shared: boolean;
  apart?: boolean;
  onSwitch: (switchView: ComponentRef<typeof View>) => void;
}) {
  const text = useText();
  const tabs = useRecipeTabs({ shared, content: usePageSectionContent() }).filter(
    (tab) => !apart || tab.key !== "ingredients"
  );
  const [selected, setPicked] = usePickedTab(tabs);
  const switchRef = useRef<ComponentRef<typeof View>>(null);
  // Every tab that has been shown; its panel stays mounted.
  const [visited, setVisited] = useState<readonly string[]>([]);

  if (selected && !visited.includes(selected)) setVisited([...visited, selected]);

  return (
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
      {tabs.map(({ key, sections }) => (
        <View
          key={key}
          className={key === selected ? "gap-4" : "hidden"}
          testID={`recipe-panel-${key}`}
        >
          <TabShownContext value={key === selected}>
            {visited.includes(key)
              ? sections.map((name) => <RecipeSection key={name} name={name} />)
              : null}
          </TabShownContext>
        </View>
      ))}
    </>
  );
}
