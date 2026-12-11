import { backOrHome } from "@/lib/after-sheet";
import { useWindowLayout } from "@/lib/window-layout";
import { useNavigation } from "expo-router";

/** A settings page's Back: unfolded, where the list stays beside the page, it leaves Settings (home
 * when a link opened it); otherwise undefined, so the header goes back as usual. */
export function useSettingsBack() {
  const { unfolded } = useWindowLayout();
  const navigation = useNavigation();
  const parent = navigation.getParent();

  return unfolded && parent ? () => backOrHome(parent) : undefined;
}
