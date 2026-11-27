// @vitest-environment jsdom
import type { ReactNode } from "react";
import React from "react";
import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

type Props = { children?: ReactNode; testID?: string };

const spies = vi.hoisted(() => ({
  // The links the server reads back, by share; none while offline.
  stored: new Map<string, string>(),
  readLink: vi.fn<(id: string, enabled?: boolean) => string | null>(),
  connectivity: { isOffline: false },
}));
const passThrough = ({ children }: Props) => <div>{children}</div>;

vi.mock("react-native", () => ({
  View: ({ children, testID }: Props) => <div data-testid={testID}>{children}</div>,
  Text: passThrough,
}));
vi.mock("heroui-native", () => ({ Skeleton: () => null }));
vi.mock("react-intl", () => ({
  useIntl: () => ({ formatMessage: ({ id }: { id: string }) => id, formatDate: () => "Nov 27" }),
}));
vi.mock("@/components/card", () => ({ Card: passThrough, CardRow: passThrough }));
vi.mock("@/components/choice-menu", () => ({ ChoiceMenu: passThrough }));
vi.mock("@/components/copy-field", () => ({
  CopyField: ({ value }: { value: string }) => (
    <output data-testid="recipe-share-url">{value}</output>
  ),
}));
vi.mock("@/components/empty-card", () => ({ EmptyCard: () => null }));
vi.mock("@/components/icon", () => ({ Ionicons: () => null }));
vi.mock("@/components/pill", () => ({ Pill: passThrough }));
vi.mock("@/components/pill-button", () => ({ PillButton: () => null }));
vi.mock("@/components/section-label", () => ({ SectionLabel: passThrough }));
vi.mock("@/components/sheet", () => ({ SheetScrollView: passThrough }));
vi.mock("@/components/slice-row", () => ({ SliceHairline: () => null }));
vi.mock("@/hooks/use-token-color", () => ({ useTokenColor: () => "grey" }));
vi.mock("@/lib/network/server-url", () => ({
  useServerUrl: () => (path: string) => `https://norish.example${path}`,
}));
vi.mock("@norish/shared-react/offline/react", () => ({
  useConnectivity: () => spies.connectivity,
}));
vi.mock("@/lib/share-subtitle", () => ({ shareSubtitle: () => "" }));

const share = (id: string, status: "active" | "revoked", hasLink = true) => ({
  id,
  status,
  hasLink,
  version: 1,
  createdAt: new Date("2026-11-27T10:00:00Z"),
});
const shares = vi.hoisted(() => ({ rows: [] as unknown[] }));

vi.mock("@norish/shared-react/recipes", () => ({
  shareLinkActions: () => [],
  useShareLinkMutations: () => ({ createShare: vi.fn(), isCreating: false }),
  useShareLinksQuery: () => ({ shares: shares.rows, isLoading: false }),
  useShareLinkUrl: (id: string, enabled = true) => {
    spies.readLink(id, enabled);

    return enabled ? (spies.stored.get(id) ?? null) : null;
  },
}));

const { useShareLinkSheet } = await import("@/components/share-link-sheet");

function Sheet() {
  return <>{useShareLinkSheet({ kind: "plannedRecipe", id: "item-1" }).body}</>;
}

describe("useShareLinkSheet", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    spies.stored.clear();
    spies.connectivity.isOffline = false;
  });

  it("gives every current link the reader made its link row, read back from the server", () => {
    spies.stored.set("share-1", "/share/abc");
    shares.rows = [
      share("share-1", "active"),
      share("share-2", "revoked"),
      share("share-3", "active", false),
    ];
    render(<Sheet />);

    expect(screen.getAllByTestId("recipe-share-url").map((field) => field.textContent)).toEqual([
      "https://norish.example/share/abc",
    ]);
    // A revoked link and one whose link was not kept are never read.
    expect(spies.readLink).not.toHaveBeenCalledWith("share-2", true);
    expect(spies.readLink).not.toHaveBeenCalledWith("share-3", true);
  });

  it("leaves the row out while the link cannot be read, as offline", () => {
    shares.rows = [share("share-1", "active")];
    render(<Sheet />);

    expect(screen.queryByTestId("recipe-share-url")).toBeNull();
  });

  it("asks the server for no link while offline", () => {
    spies.connectivity.isOffline = true;
    spies.stored.set("share-1", "/share/abc");
    shares.rows = [share("share-1", "active"), share("share-2", "active")];
    render(<Sheet />);

    expect(screen.queryByTestId("recipe-share-url")).toBeNull();
    expect(spies.readLink).not.toHaveBeenCalledWith(expect.any(String), true);
  });
});
