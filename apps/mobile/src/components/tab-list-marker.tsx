import type { ReactElement } from "react";
import React from "react";
// The one import of the experimental entry: a release that drops the marker breaks only this file.
import { ScrollViewMarker } from "react-native-screens/experimental";

/** Hands a tab's list to the tab bar, which minimises as it scrolls; a View between them hides it.
 * No bottom edge effect, as the list's fade meets the bar; the top one blurs rows under the heading. */
export function TabListMarker({ children }: { children: ReactElement }) {
  return (
    <ScrollViewMarker scrollEdgeEffects={{ bottom: "hidden", top: "soft" }} style={{ flex: 1 }}>
      {children}
    </ScrollViewMarker>
  );
}

/** Cook mode's steps draw their own fades, so no edge of their scroll views gets the system effect. */
export function PlainEdgesMarker({ children }: { children: ReactElement }) {
  return (
    <ScrollViewMarker
      scrollEdgeEffects={{ bottom: "hidden", left: "hidden", right: "hidden", top: "hidden" }}
      style={{ flex: 1 }}
    >
      {children}
    </ScrollViewMarker>
  );
}

/** iOS's own edge effects for a page whose photo starts at the screen's top: crisp at rest, blurred once
 * scrolled. React Native reuses scroll views with the last page's effect, reset only by an edge named here. */
export function PhotoPageMarker({ children }: { children: ReactElement }) {
  return (
    <ScrollViewMarker
      scrollEdgeEffects={{ left: "hidden", right: "hidden", top: "automatic" }}
      style={{ flex: 1 }}
    >
      {children}
    </ScrollViewMarker>
  );
}
