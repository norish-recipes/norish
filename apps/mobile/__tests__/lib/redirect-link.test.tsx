// @vitest-environment jsdom
import { publishSignedIn, publishSignedOut } from "@/lib/auth/auth-session-sync";
import { showGroceriesSection, useGroceriesSection } from "@/lib/groceries-section";
import { saveServerAddress } from "@/lib/network/server-address";
import {
  heldLinkOf,
  redirectLink,
  takeHeldLink,
  useHeldLinkForSignIn,
  useOpenHeldLink,
} from "@/lib/redirect-link";
import { useMarkSheetOpen } from "@/lib/tab-bar-visibility";
import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const store = vi.hoisted(() => new Map<string, string>());

vi.mock("@/lib/auth/auth-client", () => ({ resetAuthClientStorage: () => Promise.resolve() }));
vi.mock("@/lib/auth/auth-storage", () => ({ AUTH_STORAGE_KEYS: [] }));
vi.mock("@/lib/auth/app-keychain", () => ({
  appKeychain: {
    getItemAsync: (key: string) => Promise.resolve(store.get(key) ?? null),
    setItemAsync: (key: string, value: string) => Promise.resolve(void store.set(key, value)),
  },
}));
vi.mock("@/lib/auth/shared-keychain", () => ({ moveToSharedKeychain: () => Promise.resolve() }));

const dismissAll = vi.fn();
const navigate = vi.fn();

vi.mock("expo-router", () => ({
  router: { dismissAll: () => dismissAll(), navigate: (to: unknown) => navigate(to) },
  useRootNavigationState: () => ({ key: "root" }),
  useIsFocused: () => true,
  useNavigation: () => ({ addListener: () => () => {} }),
}));

describe("redirectLink", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    dismissAll.mockClear();
  });
  afterEach(() => vi.useRealTimers());

  it("dismisses an open sheet before the link navigates", async () => {
    const sheet = renderHook(() => useMarkSheetOpen());
    const result = redirectLink({ path: "/recipe/b", initial: false });

    expect(dismissAll).toHaveBeenCalledTimes(1);
    await vi.runAllTimersAsync();
    await expect(result).resolves.toBe("/(recipes)/recipe/b");
    sheet.unmount();
  });

  it("leaves a link alone with no sheet open, and the first link of a launch", async () => {
    await expect(redirectLink({ path: "/recipe/b", initial: false })).resolves.toBe(
      "/(recipes)/recipe/b"
    );

    const sheet = renderHook(() => useMarkSheetOpen());

    await expect(redirectLink({ path: "/recipe/b", initial: true })).resolves.toBe(
      "/(recipes)/recipe/b"
    );
    expect(dismissAll).not.toHaveBeenCalled();
    sheet.unmount();
  });

  it("opens a link to the Pantry on the Groceries page, already showing the Pantry", async () => {
    showGroceriesSection("list");
    const section = renderHook(() => useGroceriesSection());

    await expect(redirectLink({ path: "/groceries/pantry-add", initial: true })).resolves.toBe(
      "/groceries/pantry-add"
    );
    expect(section.result.current).toBe("list");

    await expect(redirectLink({ path: "norish://groceries/pantry", initial: true })).resolves.toBe(
      "/groceries"
    );
    expect(section.result.current).toBe("pantry");

    act(() => showGroceriesSection("list"));
    await expect(redirectLink({ path: "/groceries/pantry?x=1", initial: false })).resolves.toBe(
      "/groceries"
    );
    expect(section.result.current).toBe("pantry");
    section.unmount();
  });

  it("opens Today and a recipe link in the Recipes tab, which shares those routes with Search", async () => {
    const cases = [
      ["norish://", "/(recipes)"],
      ["norish:///", "/(recipes)"],
      ["/", "/(recipes)"],
      ["norish://recipe/b", "/(recipes)/recipe/b"],
      ["norish:///recipe/b/cook?step=2", "/(recipes)/recipe/b/cook?step=2"],
      ["exp://192.168.1.2:8081/--/recipe/b", "/(recipes)/recipe/b"],
      ["norish://cookbook/c", "/(recipes)/cookbook/c"],
      ["norish://calendar?day=2026-11-20", "norish://calendar?day=2026-11-20"],
      ["/recipe/b/cook?step=2", "/(recipes)/recipe/b/cook?step=2"],
      ["/cookbook/c", "/(recipes)/cookbook/c"],
      ["exp://192.168.1.2:8081/--/cookbook/c?x=1", "/(recipes)/cookbook/c?x=1"],
      ["norish://calendar?next=/--/recipe/b", "norish://calendar?next=/--/recipe/b"],
      ["/calendar?next=/--/recipe/b", "/calendar?next=/--/recipe/b"],
      ["/groceries", "/groceries"],
    ];

    for (const [path, opened] of cases) {
      await expect(redirectLink({ path: path!, initial: true })).resolves.toBe(opened);
    }
  });
});

const T = "a".repeat(43);
const S = "s".repeat(32);
const R = "123e4567-e89b-12d3-a456-426614174000";
const INVITE = { pathname: "/invite/[token]", params: { token: T, server: undefined } };

describe("heldLinkOf", () => {
  it("opens an invite, a Share Link and a recipe of a shared cookbook, naming their server", () => {
    const server = encodeURIComponent("https://norish.example");

    expect(heldLinkOf(`/invite/${T}?server=${server}`)).toEqual({
      pathname: "/invite/[token]",
      params: { token: T, server: "https://norish.example" },
    });
    expect(heldLinkOf(`/share/${S}?server=${server}`)).toEqual({
      pathname: "/share/[token]",
      params: { token: S, server: "https://norish.example" },
    });
    expect(heldLinkOf(`/share/${S}/recipes/${R}`)).toEqual({
      pathname: "/share/[token]/recipes/[recipeId]",
      params: { token: S, recipeId: R, server: undefined },
    });
  });

  it("holds no other link", () => {
    for (const path of ["/recipe/b", "/recipe/b/share", "/share", `/invite/${T}/recipes/${R}`]) {
      expect(heldLinkOf(path)).toBeNull();
    }
  });
});

describe("an invite or Share Link opened signed out", () => {
  beforeEach(() => navigate.mockClear());
  afterEach(() => {
    publishSignedOut(null);
    takeHeldLink();
  });

  it("is held for the sign-in it waits on, once", async () => {
    await redirectLink({ path: `norish://invite/${T}`, initial: true });

    expect(takeHeldLink()).toEqual(INVITE);
    expect(takeHeldLink()).toBeNull();

    await redirectLink({ path: `norish://share/${S}/recipes/${R}`, initial: true });
    expect(takeHeldLink()).toEqual({
      pathname: "/share/[token]/recipes/[recipeId]",
      params: { token: S, recipeId: R, server: undefined },
    });
  });

  it("is not held while signed in, nor is any other link", async () => {
    await redirectLink({ path: "norish://recipe/b", initial: true });
    expect(takeHeldLink()).toBeNull();

    publishSignedIn("user-1");
    await redirectLink({ path: `norish://invite/${T}`, initial: false });
    expect(takeHeldLink()).toBeNull();
  });

  it("is dropped when its sign-in screen is left, so a later sign-in opens no invite", async () => {
    await redirectLink({ path: `norish://invite/${T}`, initial: true });
    renderHook(() => useHeldLinkForSignIn()).unmount();
    await Promise.resolve();

    publishSignedIn("user-1");
    renderHook(() => useOpenHeldLink());
    expect(navigate).not.toHaveBeenCalled();
  });

  it("opens once at a sign-in from its sign-in screen", async () => {
    await redirectLink({ path: `norish://invite/${T}`, initial: true });
    const signIn = renderHook(() => useHeldLinkForSignIn());

    act(() => {
      publishSignedIn("user-1");
      signIn.unmount();
    });
    await Promise.resolve();
    renderHook(() => useOpenHeldLink()).unmount();
    renderHook(() => useOpenHeldLink());

    expect(navigate).toHaveBeenCalledTimes(1);
    expect(navigate).toHaveBeenCalledWith(INVITE);
  });

  it("opens a Share Link once at the sign-in it waited on", async () => {
    await redirectLink({ path: `norish://share/${S}`, initial: true });
    const signIn = renderHook(() => useHeldLinkForSignIn());

    act(() => {
      publishSignedIn("user-1");
      signIn.unmount();
    });
    await Promise.resolve();
    renderHook(() => useOpenHeldLink()).unmount();
    renderHook(() => useOpenHeldLink());

    expect(navigate).toHaveBeenCalledTimes(1);
    expect(navigate).toHaveBeenCalledWith({
      pathname: "/share/[token]",
      params: { token: S, server: undefined },
    });
  });

  it("is dropped by a change of Server Address made from its sign-in screen", async () => {
    await redirectLink({ path: `norish://invite/${T}`, initial: true });
    renderHook(() => useHeldLinkForSignIn());
    await saveServerAddress("https://other.example");

    expect(takeHeldLink()).toBeNull();
  });

  it("opens once at a cold start that restores a session, and holds nothing", async () => {
    await redirectLink({ path: `norish://invite/${T}`, initial: true });
    publishSignedIn("user-1");
    renderHook(() => useOpenHeldLink());

    expect(navigate).toHaveBeenCalledTimes(1);
    expect(takeHeldLink()).toBeNull();
  });
});
