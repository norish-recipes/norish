import { BaseProviders } from "@/app/providers/base-providers";
import { cssFloatingDockBottomWithNav } from "@/config/css-tokens";
import { usePanelOpenStore } from "@/lib/ui/panel-open";
import { act, render } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

const toastProviderMock = vi.hoisted(() => vi.fn());
const useSessionMock = vi.hoisted(() => vi.fn(() => ({ data: null, isPending: false })));

vi.mock("@norish/shared/lib/auth/client", () => ({
  signOut: vi.fn(),
  useSession: useSessionMock,
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: vi.fn(),
  }),
}));

vi.mock("next-intl", () => ({
  useTranslations: () => (key: string) => key,
}));

vi.mock("next-themes", () => ({
  ThemeProvider: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

vi.mock("@heroui/react", () => ({
  Toast: {
    Provider: (props: unknown) => {
      toastProviderMock(props);

      return null;
    },
  },
}));

vi.mock("@/app/providers/trpc-provider", () => ({
  TRPCProviderWrapper: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

vi.mock("@/components/timer-dock", () => ({
  TimerDock: () => null,
}));

describe("BaseProviders", () => {
  const placedAt = (width: number) => {
    window.innerWidth = width;
    render(
      <BaseProviders>
        <div>content</div>
      </BaseProviders>
    );

    return () => toastProviderMock.mock.lastCall![0];
  };

  it("places one toast bottom right on desktop, open panel or not", () => {
    const props = placedAt(1280);
    let close = () => {};

    expect(props()).toMatchObject({ placement: "bottom end", maxVisibleToasts: 1 });
    act(() => {
      close = usePanelOpenStore.getState().markPanelOpen();
    });
    expect(props().placement).toBe("bottom end");
    act(() => close());
  });

  it("places a phone's toast above the nav, and at the top while a panel is open", () => {
    const props = placedAt(390);
    let close = () => {};

    expect(props()).toMatchObject({
      placement: "bottom",
      style: { bottom: cssFloatingDockBottomWithNav },
    });
    act(() => {
      close = usePanelOpenStore.getState().markPanelOpen();
    });
    expect(props()).toMatchObject({ placement: "top", style: undefined });
    act(() => close());
    expect(props().placement).toBe("bottom");
  });

  // HeroUI's region narrows to a centred card at 640 px, below the phone breakpoint.
  it("keeps a phone's toast full width up to the phone breakpoint", () => {
    expect(placedAt(700)().width).toBe("calc(100vw - 2rem)");
    expect(placedAt(1280)().width).toBeUndefined();
  });

  it("does not disable toast animations", () => {
    render(
      <BaseProviders>
        <div>content</div>
      </BaseProviders>
    );

    expect(toastProviderMock).toHaveBeenCalledWith(
      expect.not.objectContaining({
        disableAnimation: true,
      })
    );
  });

  // Login and share pages mount BaseProviders and read no session.
  it("does not read the session", () => {
    render(
      <BaseProviders>
        <div>content</div>
      </BaseProviders>
    );

    expect(useSessionMock).not.toHaveBeenCalled();
  });
});
