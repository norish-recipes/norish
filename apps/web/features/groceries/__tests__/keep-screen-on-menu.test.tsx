import { GroceriesListActions } from "@/features/groceries/components/header/list-actions";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import "@testing-library/jest-dom";

const setPreference = vi.hoisted(() => vi.fn());

vi.mock("@norish/shared-react/groceries", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useHasGroceries: () => false,
  useGroceriesMutations: () => ({}),
}));
vi.mock("@norish/shared-react/reader", () => ({
  useDevicePreference: (key: string) => [false, (next: unknown) => setPreference(key, next)],
  useHousehold: () => ({ household: null }),
}));
vi.mock("next-intl", () => ({ useTranslations: () => (key: string) => key }));

beforeAll(() => {
  // React Aria scrolls the focused item into view when a menu opens; jsdom has no scrollTo.
  Element.prototype.scrollTo ??= () => {};
});

afterEach(() => {
  Reflect.deleteProperty(navigator, "wakeLock");
});

const openMenu = async () => {
  render(<GroceriesListActions />);
  await userEvent.click(screen.getByRole("button", { name: "viewMode" }));
  await screen.findByRole("menuitem", { name: "manageStores" });
};

describe("Keep screen on in the grocery list's menu", () => {
  it("is off at first and turns on", async () => {
    Object.defineProperty(navigator, "wakeLock", { configurable: true, value: {} });
    await openMenu();
    await userEvent.click(screen.getByRole("menuitem", { name: /keepScreenOn/ }));

    expect(setPreference).toHaveBeenCalledWith("groceryKeepScreenOn", true);
  });

  it("is hidden where the browser can't keep the screen on", async () => {
    await openMenu();

    expect(screen.queryByRole("menuitem", { name: /keepScreenOn/ })).toBeNull();
  });
});
