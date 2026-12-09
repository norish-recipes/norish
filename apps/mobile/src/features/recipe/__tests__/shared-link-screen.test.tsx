// @vitest-environment jsdom
import type { ReactNode } from "react";
import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createTestQueryClient, createTestWrapper } from "@norish/shared-react/platform/testing";
import { useDevicePreference } from "@norish/shared-react/reader";
import {
  DEVICE_PREFERENCE_DEFAULTS,
  deviceBlocks,
} from "@norish/shared/contracts/zod/device-preferences";

const TOKEN = "a".repeat(32);
const RECIPE = "123e4567-e89b-12d3-a456-426614174000";
const HERE = { token: TOKEN, server: "https://norish.example" };

const held = vi.hoisted(() => ({
  params: {} as Record<string, string>,
  read: { view: null, error: null } as { view: unknown; error: unknown },
  offline: false,
  asked: vi.fn(),
  shown: vi.fn(),
  replaced: vi.fn(),
}));

vi.mock("react-native", () => ({
  View: ({ children, testID }: { children?: ReactNode; testID?: string }) => (
    <div data-testid={testID}>{children}</div>
  ),
  Text: ({ children }: { children?: ReactNode }) => <span>{children}</span>,
}));
vi.mock("expo-router", () => ({
  Stack: { Screen: () => null },
  useLocalSearchParams: () => held.params,
  useRouter: () => ({ replace: held.replaced }),
}));
vi.mock("react-intl", () => ({
  useIntl: () => ({ formatDate: () => "Monday", formatMessage: ({ id }: { id: string }) => id }),
}));
vi.mock("@/components/empty-card", () => ({
  EmptyCard: ({
    title,
    testID,
    action,
  }: {
    title: string;
    testID: string;
    action?: { label: string; testID: string; onPress: () => void };
  }) => (
    <>
      <p data-testid={testID}>{title}</p>
      {action ? (
        <button data-testid={action.testID} onClick={action.onPress}>
          {action.label}
        </button>
      ) : null}
    </>
  ),
}));
vi.mock("@/components/icon", () => ({ Ionicons: () => null }));
vi.mock("@/hooks/use-token-color", () => ({ useTokenColor: () => "grey" }));
vi.mock("@/lib/after-sheet", () => ({ closeSheet: vi.fn() }));
vi.mock("@/lib/i18n/use-text", () => ({ useText: () => (id: string) => id }));
vi.mock("@/lib/auth/auth-headers", () => ({ authHeaders: () => ({}) }));
vi.mock("@/lib/network/server-address", async () => ({
  ServerAddressContext: (await import("react")).createContext("https://norish.example"),
}));
vi.mock("@norish/shared-react/offline/react", () => ({
  useConnectivity: () => ({ isOffline: held.offline }),
}));
vi.mock("@norish/shared-react/trpc", () => {
  const key = [["user", "getDevicePreferences"], { type: "query" }];
  const trpc = {
    user: {
      getDevicePreferences: {
        queryKey: () => key,
        queryOptions: () => ({ queryKey: key, queryFn: () => Promise.reject(new Error("unread")) }),
      },
      setDevicePreferences: {
        mutationKey: () => [["user", "setDevicePreferences"]],
        mutationOptions: (options: object) => options,
      },
    },
  };

  return { isNotFoundError: (error: unknown) => error === "not-found", useTRPC: () => trpc };
});
vi.mock("@norish/shared-react/recipes", () => ({
  ShownPageRecipe: ({ link, children }: { link: unknown; children?: ReactNode }) => (
    held.shown(link),
    children
  ),
  // A null token asks the server nothing.
  useSharedViewQuery: (token: string | null, recipeId: string | null) => (
    token !== null && held.asked(token, recipeId),
    held.read
  ),
}));
vi.mock("../components/screen-keep-awake", () => ({ ScreenKeepAwake: () => null }));
vi.mock("../screens/recipe-screen", () => ({
  RecipePage: ({ heading, shared }: { heading?: ReactNode; shared?: boolean }) => {
    const [amounts] = useDevicePreference("amountDisplay");
    const [hidden] = useDevicePreference("hiddenItems");

    return (
      <main
        data-amounts={amounts}
        data-hidden={hidden.join()}
        data-shared={shared}
        data-testid="recipe-page"
      >
        {heading}
      </main>
    );
  },
  RecipeSkeleton: () => <p data-testid="recipe-skeleton" />,
}));

const { SharedLinkScreen: Screen } = await import("../screens/shared-link-screen");
const { default: NotFoundRoute } = await import("@/app/+not-found");

const Cookbook = ({ token }: { token: string }) => <p data-testid={`cookbook-${token}`} />;
// The signed-in reader's own choices sit in the cache, as the app holds them.
function SharedLinkScreen() {
  const queryClient = createTestQueryClient();
  const Wrapper = createTestWrapper(queryClient);

  queryClient.setQueryData(
    [["user", "getDevicePreferences"], { type: "query" }],
    deviceBlocks({
      phone: {
        ...DEVICE_PREFERENCE_DEFAULTS,
        amountDisplay: "decimal",
        hiddenItems: ["nutrition"],
      },
    })
  );

  return (
    <Wrapper>
      <Screen Cookbook={Cookbook} />
    </Wrapper>
  );
}

const recipeView = { kind: "recipe", recipe: {}, copy: null };

describe("SharedLinkScreen", () => {
  beforeEach(() => {
    held.params = HERE;
  });
  afterEach(() => {
    held.read = { view: null, error: null };
    held.offline = false;
    held.asked.mockClear();
    held.shown.mockClear();
  });

  it("says a link of another server is not this one's, and never asks for it", () => {
    held.params = { token: TOKEN, server: "https://elsewhere.example" };
    render(<SharedLinkScreen />);

    expect(screen.getByTestId("share-link-other-server").textContent).toBe(
      "common.links.otherServer"
    );
    expect(held.asked).not.toHaveBeenCalled();
  });

  it("opens a link of this server", () => {
    held.params = { token: TOKEN, server: "https://norish.example/" };
    held.read = { view: recipeView, error: null };
    render(<SharedLinkScreen />);

    expect(held.asked).toHaveBeenCalledWith(TOKEN, null);
    expect(screen.getByTestId("recipe-page").dataset.shared).toBe("true");
    // The reader's own Hidden Items and choices never apply to a link.
    expect(screen.getByTestId("recipe-page").dataset.amounts).toBe("fraction");
    expect(screen.getByTestId("recipe-page").dataset.hidden).toBe("");
    expect(held.shown).toHaveBeenCalledWith({
      token: TOKEN,
      recipeId: null,
      server: "https://norish.example/",
    });
  });

  it("opens a link naming no server, or a token this server never issues, as a dead link", () => {
    for (const params of [
      { token: TOKEN },
      { ...HERE, token: "abc" },
      { ...HERE, recipeId: "r1" },
    ]) {
      held.params = params;
      render(<SharedLinkScreen />).unmount();
    }
    held.params = { token: TOKEN };
    render(<SharedLinkScreen />);

    expect(screen.getByTestId("share-link-gone").textContent).toBe("common.notFound.shareLink");
    expect(held.asked).not.toHaveBeenCalled();
  });

  it("says a dead link no longer works", () => {
    held.read = { view: null, error: "not-found" };
    render(<SharedLinkScreen />);

    expect(screen.getByTestId("share-link-gone").textContent).toBe("common.notFound.shareLink");
  });

  it("answers a path the app does not know as a dead link, with the way home", () => {
    render(<NotFoundRoute />);

    expect(screen.getByTestId("share-link-gone").textContent).toBe("common.notFound.shareLink");
    fireEvent.click(screen.getByTestId("unknown-link-home"));
    expect(held.replaced).toHaveBeenCalledWith("/");
  });

  it("says it needs a connection offline", () => {
    held.offline = true;
    render(<SharedLinkScreen />);

    expect(screen.getByTestId("share-link-offline").textContent).toBe("common.links.offline");
  });

  it("shows a cookbook's recipe under the same link, and a planned recipe under its day", () => {
    held.params = { ...HERE, recipeId: RECIPE };
    held.read = { view: recipeView, error: null };
    render(<SharedLinkScreen />).unmount();
    expect(held.asked).toHaveBeenCalledWith(TOKEN, RECIPE);
    expect(held.shown).toHaveBeenCalledWith({ ...HERE, recipeId: RECIPE });

    held.params = HERE;
    held.read = {
      view: { kind: "plannedRecipe", place: { date: "2026-12-01", slot: "Dinner" }, recipe: {} },
      error: null,
    };
    render(<SharedLinkScreen />);
    expect(screen.getByTestId("shared-planned-for").textContent).toBe(
      "Monday · common.slots.dinner"
    );
  });

  it("opens a cookbook's link on the cookbook page", () => {
    held.read = { view: { kind: "cookbook", cookbook: {}, copy: null }, error: null };
    render(<SharedLinkScreen />);

    expect(screen.queryByTestId(`cookbook-${TOKEN}`)).not.toBeNull();
  });
});
