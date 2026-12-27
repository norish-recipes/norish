import { GroceriesRoot } from "@/features/groceries/groceries-root";
import { act, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import "@testing-library/jest-dom";

import { useGroceriesUiStore } from "@norish/shared-react/groceries";

const path = vi.hoisted(() => ({ current: "/groceries" }));
const keepOn = vi.hoisted(() => ({ current: false }));

vi.mock("@norish/shared-react/reader", () => ({
  useDevicePreference: () => [keepOn.current, vi.fn()],
}));

vi.mock("next/navigation", () => ({ usePathname: () => path.current }));
vi.mock("@/features/groceries/components/header/groceries-header", () => ({
  GroceriesHeader: ({ view }: { view: string }) => <h1>{view}</h1>,
  VIEW_TRANSITION: {},
}));
vi.mock("@/features/groceries/components/list/add-grocery-button", () => ({
  default: () => <button type="button">add</button>,
  AddPantryButton: () => <button type="button">add to pantry</button>,
}));
vi.mock("@/features/groceries/groceries-list-screen", () => ({
  GroceriesListScreen: () => <p>list screen</p>,
}));
vi.mock("@/features/groceries/pantry-screen", () => ({ PantryScreen: () => <p>pantry screen</p> }));
vi.mock("@norish/shared-react/groceries", async (importOriginal) => ({
  ...(await importOriginal()),
  useGroceriesSubscription: () => undefined,
  useStoresSubscription: () => undefined,
  useStorePricesSubscription: () => undefined,
  useStoreAislesSubscription: () => undefined,
  usePantrySubscription: () => undefined,
}));
vi.mock("@norish/shared-react/config", async (importOriginal) => ({
  ...(await importOriginal()),
  useIngredientsSubscription: () => undefined,
}));

describe("GroceriesRoot", () => {
  afterEach(() => {
    path.current = "/groceries";
    keepOn.current = false;
    Reflect.deleteProperty(navigator, "wakeLock");
    Reflect.deleteProperty(document, "visibilityState");
  });

  function browserLocks() {
    const release = vi.fn(async () => {});
    const request = vi.fn(async () => ({
      release,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }));

    Object.defineProperty(navigator, "wakeLock", { configurable: true, value: { request } });

    return { request, release };
  }

  function show(visibilityState: DocumentVisibilityState) {
    Object.defineProperty(document, "visibilityState", {
      configurable: true,
      value: visibilityState,
    });
    act(() => void document.dispatchEvent(new Event("visibilitychange")));
  }

  it("leaves the screen alone until the reader asks", () => {
    const { request } = browserLocks();

    render(<GroceriesRoot />);

    expect(request).not.toHaveBeenCalled();
  });

  it("holds the screen on while open, asks again on return, and lets go on leaving", async () => {
    const { request, release } = browserLocks();

    keepOn.current = true;
    const view = render(<GroceriesRoot />);
    await act(async () => {});
    expect(request).toHaveBeenCalledTimes(1);

    show("hidden");
    show("visible");
    await act(async () => {});
    expect(request).toHaveBeenCalledTimes(2);

    release.mockClear();
    view.unmount();
    expect(release).toHaveBeenCalledTimes(1);
  });

  it("draws the view its address names under the header, with that view's add pill", async () => {
    const view = render(<GroceriesRoot />);

    expect(screen.getByRole("heading")).toHaveTextContent("list");
    expect(screen.getByText("list screen")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "add" })).toBeInTheDocument();

    path.current = "/groceries/pantry";
    view.rerender(<GroceriesRoot />);

    expect(screen.getByRole("heading")).toHaveTextContent("pantry");
    expect(screen.getByText("pantry screen")).toBeInTheDocument();
    // The list slides out and the pill fades out first.
    await waitFor(() => expect(screen.queryByText("list screen")).toBeNull());
    await waitFor(() => expect(screen.queryByRole("button", { name: "add" })).toBeNull());
    expect(screen.getByRole("button", { name: "add to pantry" })).toBeInTheDocument();
  });

  it("leaves with every panel closed, so the next visit opens on the list alone", () => {
    const view = render(<GroceriesRoot />);

    useGroceriesUiStore.getState().setStoreManagerOpen(true);
    useGroceriesUiStore.getState().setEditingGroceryId("g1");
    view.unmount();

    expect(useGroceriesUiStore.getState()).toMatchObject({
      storeManagerOpen: false,
      editingGroceryId: null,
    });
  });
});
