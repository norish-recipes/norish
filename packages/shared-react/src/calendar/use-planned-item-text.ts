import type { PlannedItemFromQuery } from "@norish/shared/contracts";

import { usePlatform } from "../platform/platform";
import {
  buildPlannedItemSubtitle,
  getPlannedItemTitle,
  plannedItemDetails,
} from "./todays-meals";

/** A planned item's title, subtitle and its parts in the app's language. */
export function usePlannedItemText() {
  const { toast } = usePlatform();

  return (item: PlannedItemFromQuery | undefined) => {
    const labels = {
      note: toast.translate("calendar.timeline.note"),
      serving: toast.translate("calendar.timeline.serving"),
      servings: toast.translate("calendar.timeline.servings"),
    };

    return {
      title: getPlannedItemTitle(item, toast.translate("calendar.timeline.untitled")),
      subtitle: buildPlannedItemSubtitle(item, labels),
      details: item && plannedItemDetails(item, labels),
    };
  };
}
