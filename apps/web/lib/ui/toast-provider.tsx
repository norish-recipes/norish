"use client";

import { cssFloatingDockBottomWithNav } from "@/config/css-tokens";
import { useIsMobile } from "@/hooks/use-is-mobile";
import { usePanelOpenStore } from "@/lib/ui/panel-open";
import { Toast } from "@heroui/react";

/** Bottom right on desktop; on a phone above the bottom nav, or at the top over an open panel. */
export function AppToastProvider() {
  const phone = useIsMobile();
  const panelOpen = usePanelOpenStore((state) => state.openCount > 0);
  const aboveNav = phone && !panelOpen;

  return (
    <Toast.Provider
      maxVisibleToasts={1}
      placement={phone ? (panelOpen ? "top" : "bottom") : "bottom end"}
      style={aboveNav ? { bottom: cssFloatingDockBottomWithNav } : undefined}
      // HeroUI stops filling the width at 640 px, short of the phone breakpoint.
      width={phone ? "calc(100vw - 2rem)" : undefined}
    />
  );
}
