import type { ComponentRef } from "react";
import React, { useRef, useState } from "react";
import { View } from "react-native";
import { Segmented } from "@/components/segmented";
import { useText } from "@/lib/i18n/use-text";

import { usePickedTab, useRecipeTabs } from "@norish/shared-react/reader";
import { usePageSectionContent } from "@norish/shared-react/recipes";

import { RecipeSection } from "./recipe-sections";
import { TabShownContext } from "./tab-shown";

/** The page's tabs; one tab draws no switch. A panel mounts when first picked and stays, so a
 * ticked row or a done step outlives a switch. */
export function RecipeTabs({
  shared,
  onSwitch,
}: {
  shared: boolean;
  onSwitch: (switchView: ComponentRef<typeof View>) => void;
}) {
  const text = useText();
  const tabs = useRecipeTabs({ shared, content: usePageSectionContent() });
  const [selected, setPicked] = usePickedTab(tabs);
  const switchRef = useRef<ComponentRef<typeof View>>(null);
  // The tabs left behind, whose panels stay mounted.
  const [visited, setVisited] = useState<readonly string[]>([]);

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
              setVisited((keys) => [...keys, ...(selected ? [selected] : []), key]);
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
            {key === selected || visited.includes(key)
              ? sections.map((name) => <RecipeSection key={name} name={name} />)
              : null}
          </TabShownContext>
        </View>
      ))}
    </>
  );
}
