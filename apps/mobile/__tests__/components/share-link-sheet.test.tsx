// @vitest-environment jsdom
import type { ReactNode } from "react";
import React from "react";
import { act, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

type Props = { children?: ReactNode; testID?: string };
type Item = { key: string; label: string; onPress: () => void };

const spies = vi.hoisted(() => ({
  // The links the server reads back, by share; none while offline.
  stored: new Map<string, string>(),
  readLink: vi.fn<(id: string, enabled?: boolean) => string | null>(),
  connectivity: { isOffline: false },
  createShare: vi.fn(),
  revokeShare: vi.fn(),
  deleteShare: vi.fn(),
  confirm: vi.fn(),
  copy: vi.fn(() => Promise.resolve(true)),
  share: vi.fn(),
  expiry: [] as unknown[],
}));
const passThrough = ({ children }: Props) => <div>{children}</div>;

vi.mock("react-native", () => ({
  View: ({ children, testID }: Props) => <div data-testid={testID}>{children}</div>,
  Text: ({ children, testID }: Props) => <span data-testid={testID}>{children}</span>,
  Platform: { OS: "ios" },
  Share: { share: spies.share },
}));
vi.mock("heroui-native", () => ({ Skeleton: () => null }));
vi.mock("react-intl", () => ({
  useIntl: () => ({ formatMessage: ({ id }: { id: string }) => id, formatDate: () => "Nov 27" }),
}));
vi.mock("@/components/card", () => ({ Card: passThrough }));
vi.mock("@/components/icon-menu", () => ({
  IconMenu: ({ items }: { items: Item[] }) =>
    items.map((item) => (
      <button key={item.key} onClick={item.onPress}>
        {item.label}
      </button>
    )),
}));
vi.mock("@/components/segmented", () => ({
  Segmented: ({ value }: { value: unknown }) => (spies.expiry.push(value), null),
}));
vi.mock("@/components/pill", () => ({ Pill: passThrough }));
vi.mock("@/components/section-label", () => ({ SectionLabel: passThrough }));
vi.mock("@/components/sheet", () => ({ SheetScrollView: passThrough }));
vi.mock("@/components/slice-row", () => ({ SliceHairline: () => null }));
vi.mock("@/hooks/use-confirm", () => ({ useConfirm: () => spies.confirm }));
vi.mock("@/hooks/use-copy-to-clipboard", () => ({
  useCopyToClipboard: () => ({ copy: spies.copy, copied: null }),
}));
vi.mock("@/components/copy-field", () => ({
  CopyField: ({ value, testID }: { value: string; testID: string }) => (
    <output data-testid={testID}>{value}</output>
  ),
}));
vi.mock("@/lib/after-sheet", () => ({ closeSheet: vi.fn() }));
vi.mock("@/lib/network/server-url", () => ({
  useServerUrl: () => (path: string) => `https://norish.example${path}`,
}));
vi.mock("@norish/shared-react/offline/react", () => ({
  useConnectivity: () => spies.connectivity,
}));
vi.mock("@/lib/share-subtitle", () => ({ shareEnding: () => "" }));

const share = (id: string, status: "active" | "revoked", hasLink = true) => ({
  id,
  status,
  hasLink,
  version: 1,
  createdAt: new Date("2026-11-27T10:00:00Z"),
  expiresAt: null,
  revokedAt: null,
  lastAccessedAt: null,
});
const shares = vi.hoisted(() => ({ rows: [] as unknown[] }));

vi.mock("@norish/shared-react/recipes", () => ({
  shareLinkActions: ({ status, hasLink }: { status: string; hasLink: boolean }) =>
    status === "active"
      ? hasLink
        ? ["copy", "revoke", "delete"]
        : ["revoke", "delete"]
      : ["delete"],
  useShareLinkMutations: () => ({
    createShare: spies.createShare,
    isCreating: false,
    revokeShare: spies.revokeShare,
    deleteShare: spies.deleteShare,
  }),
  useShareLinksQuery: () => ({ shares: shares.rows, isLoading: false }),
  useShareLinkUrl: (id: string, enabled = true) => {
    spies.readLink(id, enabled);

    return enabled ? (spies.stored.get(id) ?? null) : null;
  },
}));

const { useShareLinkSheet } = await import("@/components/share-link-sheet");

let sheet: ReturnType<typeof useShareLinkSheet>;

function Sheet({ name = "Soup" }: { name?: string }) {
  sheet = useShareLinkSheet({ kind: "plannedRecipe", id: "item-1" }, name);

  return <>{sheet.body}</>;
}

describe("useShareLinkSheet", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    spies.stored.clear();
    spies.connectivity.isOffline = false;
    spies.expiry = [];
  });

  it("starts the expiry at one day, with Create as the header action", () => {
    shares.rows = [];
    render(<Sheet />);

    expect(spies.expiry.at(-1)).toBe("1day");
    expect(sheet.actions.confirm?.label).toBe("common.actions.create");
  });

  it("deletes an earlier link from its menu without revoking it first, once confirmed", () => {
    shares.rows = [share("share-1", "active")];
    render(<Sheet />);

    screen.getByText("recipes.sharePanel.deleteModal.confirm").click();
    expect(spies.deleteShare).not.toHaveBeenCalled();
    expect(spies.confirm).toHaveBeenCalledWith(
      expect.objectContaining({ message: "recipes.sharePanel.deleteModal.message" })
    );
    spies.confirm.mock.calls[0]?.[0].onConfirm();
    expect(spies.deleteShare).toHaveBeenCalledWith("share-1", 1);
  });

  it("offers no Delete until the target's name is read, so the confirm never names nothing", () => {
    shares.rows = [share("share-1", "active")];
    render(<Sheet name="" />);

    expect(screen.queryByText("recipes.sharePanel.deleteModal.confirm")).toBeNull();
    expect(screen.getByText("recipes.sharePanel.revokeModal.confirm")).toBeTruthy();
  });

  it("copies and shares an earlier link's address once the server read it back", () => {
    spies.stored.set("share-1", "/share/abc");
    shares.rows = [
      share("share-1", "active"),
      share("share-2", "revoked"),
      share("share-3", "active", false),
    ];
    render(<Sheet />);

    // Only the working link that kept its address has Copy link and Share.
    expect(screen.getAllByText("recipes.sharePanel.copyLinkButton")).toHaveLength(1);
    screen.getByText("recipes.sharePanel.copyLinkButton").click();
    expect(spies.copy).toHaveBeenCalledWith("https://norish.example/share/abc", expect.anything());
    screen.getByText("recipes.actions.share").click();
    expect(spies.share).toHaveBeenCalledWith({ url: "https://norish.example/share/abc" });
    // A revoked link and one whose link was not kept are never read.
    expect(spies.readLink).not.toHaveBeenCalledWith("share-2", true);
    expect(spies.readLink).not.toHaveBeenCalledWith("share-3", true);
  });

  it("asks the server for no link while offline, so no Copy link shows", () => {
    spies.connectivity.isOffline = true;
    spies.stored.set("share-1", "/share/abc");
    shares.rows = [share("share-1", "active")];
    render(<Sheet />);

    expect(screen.queryByText("recipes.sharePanel.copyLinkButton")).toBeNull();
    expect(spies.readLink).not.toHaveBeenCalledWith(expect.any(String), true);
  });

  it("shows only the new link once made, in its link field, with Done in the header", async () => {
    shares.rows = [share("share-1", "active")];
    spies.createShare.mockResolvedValue({ ...share("share-9", "active"), url: "/share/new" });
    const { rerender } = render(<Sheet />);

    await act(async () => {
      await sheet.actions.confirm?.onPress?.();
    });
    rerender(<Sheet />);

    expect(screen.getByTestId("share-url").textContent).toBe("https://norish.example/share/new");
    expect(screen.queryByTestId("recipe-share-share-1")).toBeNull();
    expect(sheet.actions.confirm?.label).toBe("common.actions.done");
    expect(sheet.actions.secondary).toBeUndefined();
  });
});
