// @vitest-environment jsdom
import type { ReactNode } from "react";
import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

type Header = {
  confirm?: { label: string; onPress?: () => unknown; disabled?: boolean };
  secondary?: { label: string; destructive?: boolean }[];
};

const state = vi.hoisted(() => ({
  push: vi.fn(),
  shares: [] as unknown[],
  stored: null as string | null,
  header: {} as Header,
}));

vi.mock("react-native", () => ({ View: ({ children }: { children?: ReactNode }) => children }));
vi.mock("@/components/card", () => ({
  Card: ({ children }: { children: ReactNode }) => children,
  CardRow: ({ label, value }: { label: string; value?: string }) => `${label}:${value ?? ""}|`,
}));
vi.mock("@/components/card-photo", () => ({ CardPhoto: () => null }));
vi.mock("@/components/icon", () => ({ Ionicons: () => null }));
vi.mock("@/components/modal-header", () => ({
  destructiveAction: (label: string, onPress: () => void) => ({ label, onPress, destructive: true }),
}));
vi.mock("@/components/pill", () => ({ Pill: ({ children }: { children: string }) => children }));
vi.mock("@/components/share-link-sheet", () => ({
  SHARE_STATUS_TONE: {},
  ShareLinkCard: ({ url }: { url: string | null }) => `card:${url ?? ""}|`,
  shareUrl: vi.fn(),
}));
vi.mock("@/components/sheet", () => ({
  FitSheet: ({ children, ...header }: Header & { children: ReactNode }) => (
    (state.header = header),
    children
  ),
}));
vi.mock("@/hooks/use-close-when-gone", () => ({ useCloseWhenGone: () => {} }));
vi.mock("@/hooks/use-copy-to-clipboard", () => ({
  useCopyToClipboard: () => ({ copy: vi.fn(), copied: null }),
}));
vi.mock("@/hooks/use-token-color", () => ({ useTokenColor: () => "white" }));
vi.mock("@/lib/i18n/use-text", () => ({ useText: () => (id: string) => id }));
vi.mock("@/lib/network/server-url", () => ({
  useServerUrl: () => (path: string) => `https://n${path}`,
}));
vi.mock("@/lib/share-subtitle", () => ({ shareEnding: () => "" }));
vi.mock("react-intl", () => ({ useIntl: () => ({ formatDate: () => "Dec 1" }) }));
vi.mock("expo-router", () => ({
  useRouter: () => ({ push: state.push }),
  useLocalSearchParams: () => ({ id: "s1" }),
}));
vi.mock("@norish/shared-react/offline/react", () => ({
  useConnectivity: () => ({ isOffline: false }),
}));
vi.mock("@norish/shared-react/recipes", () => ({
  revokeIsFinal: () => false,
  shareLinkActions: ({ status }: { status: string }) =>
    status === "active" ? ["copy", "revoke", "delete"] : ["reactivate", "delete"],
  useMyShareLinksQuery: () => ({ shares: state.shares, answered: true }),
  useShareLinkMutations: () => ({}),
  useShareLinkUrl: () => state.stored,
}));
vi.mock("../components/connection-list", () => ({
  ConnectionList: ({ children }: { children: ReactNode }) => children,
}));
vi.mock("../components/settings-group", () => ({
  SettingsGroup: ({ title, children }: { title: string; children: ReactNode }) => (
    <section aria-label={title}>{children}</section>
  ),
}));
vi.mock("../components/settings-page", () => ({
  SettingsPage: ({ children }: { children: ReactNode }) => children,
}));
vi.mock("../components/settings-row", () => ({
  SettingsRow: ({ title, onPress }: { title: string; onPress: () => void }) => (
    <button onClick={onPress}>{title}</button>
  ),
}));
vi.mock("../hooks/use-confirmed-write", () => ({ useConfirmedWrite: () => () => () => {} }));

const { ShareLinksScreen } = await import("../screens/share-links-screen");
const { ShareLinkScreen } = await import("../screens/share-link-screen");

const link = (id: string, name: string, status: "active" | "expired" | "revoked") => ({
  id,
  name,
  status,
  hasLink: true,
  version: 1,
  image: null,
  target: { kind: "recipe", id: `r-${id}` },
  createdAt: new Date(),
  expiresAt: null,
  revokedAt: null,
  lastAccessedAt: null,
});

describe("the Share links page", () => {
  beforeEach(() => vi.clearAllMocks());

  it("lists working links first and the expired and revoked under their own label", () => {
    state.shares = [
      link("s1", "Soup", "expired"),
      link("s2", "Pie", "active"),
      link("s3", "Tart", "revoked"),
    ];
    render(<ShareLinksScreen />);

    const groups = screen.getAllByRole("region");

    expect(groups.map((group) => [group.getAttribute("aria-label"), group.textContent])).toEqual([
      ["recipes.sharePanel.status.active", "Pie"],
      ["settings.user.shareLinks.endedGroup", "SoupTart"],
    ]);
  });

  it("opens a link's panel from its row", () => {
    state.shares = [link("s2", "Pie", "active")];
    render(<ShareLinksScreen />);

    screen.getByText("Pie").click();
    expect(state.push).toHaveBeenCalledWith({
      pathname: "/settings/share-link",
      params: { id: "s2" },
    });
  });
});

describe("a link's panel", () => {
  it("puts Copy link in the header and Share, Revoke and Delete link in its menu", () => {
    state.shares = [link("s1", "Soup", "active")];
    state.stored = "/share/abc";
    render(<ShareLinkScreen />);

    expect(state.header.confirm?.label).toBe("recipes.sharePanel.copyLinkButton");
    expect(state.header.secondary?.map((action) => action.label)).toEqual([
      "recipes.actions.share",
      "settings.user.shareLinks.revokeModal.confirm",
      "settings.user.shareLinks.deleteModal.confirm",
    ]);
    expect(document.body.textContent).toContain("card:https://n/share/abc|");
  });

  it("holds Copy link until the address is read, and offers no Share without one", () => {
    state.shares = [link("s1", "Soup", "active")];
    state.stored = null;
    render(<ShareLinkScreen />);

    expect(state.header.confirm?.onPress).toBeUndefined();
    expect(state.header.secondary?.map((action) => action.label)).not.toContain(
      "recipes.actions.share"
    );
  });

  it("offers an ended link Reactivate and the red bin, with no address", () => {
    state.shares = [link("s1", "Soup", "revoked")];
    render(<ShareLinkScreen />);

    expect(state.header.confirm?.label).toBe("settings.user.shareLinks.reactivateModal.confirm");
    expect(state.header.secondary).toEqual([
      expect.objectContaining({
        label: "settings.user.shareLinks.deleteModal.confirm",
        destructive: true,
      }),
    ]);
    expect(document.body.textContent).not.toContain("card:");
    expect(document.body.textContent).toContain("settings.user.details.status");
  });
});
