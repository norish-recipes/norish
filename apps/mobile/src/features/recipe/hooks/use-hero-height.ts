import type { ComponentRef } from "react";
import type { LayoutChangeEvent, View } from "react-native";
import { useState } from "react";
import { useWindowLayout } from "@/lib/window-layout";

import { heroPhoto } from "../components/recipe-hero";

/** The photo's height over the title block that `titleBlock` is spread on, measured as the block is
 * first drawn and as it changes. */
export function useHeroHeight(hasPhoto: boolean) {
  const { recipeHero } = useWindowLayout();
  const [titleBlockHeight, setTitleBlockHeight] = useState(0);

  return {
    heroHeight: recipeHero(titleBlockHeight, heroPhoto(hasPhoto)),
    titleBlockHeight,
    titleBlock: {
      // `onLayout` comes after the first frame, which would show the photo at its full height.
      ref: (view: ComponentRef<typeof View> | null) => {
        if (view) setTitleBlockHeight(view.getBoundingClientRect().height);
      },
      onLayout: ({ nativeEvent: { layout } }: LayoutChangeEvent) =>
        setTitleBlockHeight(layout.height),
    },
  };
}
