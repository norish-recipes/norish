import { useWindowLayout } from "@/lib/window-layout";
import { useNavigation } from "expo-router";

/** A settings page's Back: unfolded, where the list stays beside the page, it leaves Settings;
 * otherwise undefined, so the header goes back as usual. */
export function useSettingsBack() {
  const { unfolded } = useWindowLayout();
  const navigation = useNavigation();

  return unfolded ? () => navigation.getParent()?.goBack() : undefined;
}
