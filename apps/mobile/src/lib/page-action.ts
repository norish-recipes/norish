import type { Ionicons } from "@/components/icon";
import type { Href } from "expo-router";
import type { ComponentProps } from "react";
import { createMark } from "@/lib/mark";

/** A page's action (Cook, Add recipe, Add items, Plan recipe): its icon, label, test id and route. */
export type PageAction = {
  icon: ComponentProps<typeof Ionicons>["name"];
  labelId: string;
  testID: string;
  route: Href;
};

// The tab bar decides the action; on a side-bar window the page draws it as a bar item.
const shown = createMark<PageAction | null>(null);

/** The action of the page on screen: the accessory's on an iPhone, the glass bar item on the Duo. */
export const usePageAction = shown.use;
export const setPageAction = shown.set;
