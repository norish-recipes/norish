// The real window rules at a test's window: `vi.mock("@/lib/window-layout", async () =>
// (await import(".../__tests__/mocks/window-layout")).windowAt(() => [width, height, sideBar]))`.
import type { windowLayout } from "@/lib/window-layout";
import { vi } from "vitest";

export async function windowAt(window: () => Parameters<typeof windowLayout>) {
  const real = await vi.importActual<typeof import("@/lib/window-layout")>("@/lib/window-layout");

  const useWindowLayout = () => real.windowLayout(...window());

  return {
    ...real,
    useWindowLayout,
    useSideBarScreens: () => real.sideBarScreens(useWindowLayout()),
  };
}
