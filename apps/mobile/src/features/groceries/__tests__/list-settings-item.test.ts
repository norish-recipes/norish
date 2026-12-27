import { describe, expect, it, vi } from "vitest";

import { listSettingsItem } from "../components/list-settings-item";

const intl = { formatMessage: ({ id }: { id: string }) => id } as never;
const base = {
  view: "store" as "store" | "recipe",
  grouped: true,
  keepScreenOn: false,
  canClear: true,
  onManageStores: vi.fn(),
  onView: vi.fn(),
  onGrouped: vi.fn(),
  onKeepScreenOn: vi.fn(),
  onClear: vi.fn(),
};

function menuOf(overrides: Partial<typeof base>) {
  return rootOf(overrides).items;
}

function rootOf(overrides: Partial<typeof base>) {
  const item = listSettingsItem(intl, { ...base, ...overrides });

  if (item.type !== "menu") throw new Error("not a menu");

  return item.menu;
}

describe("listSettingsItem", () => {
  it("marks the view mode and offers grouping and Clear list by store", () => {
    const items = menuOf({});

    expect(items).toHaveLength(5);
    expect(items[1]).toMatchObject({ type: "action", state: "on" });
    expect(items[4]).toMatchObject({ type: "submenu" });
  });

  it("gives no row a leading icon, so every row starts on the same line", () => {
    const rows = menuOf({}).filter((item) => item.type === "action");

    expect(rows.length).toBeGreaterThan(1);
    for (const row of rows) expect(row).not.toHaveProperty("icon");
  });

  it("drops grouping by recipe and Clear list on an empty list", () => {
    expect(menuOf({ view: "recipe", canClear: false })).toHaveLength(3);
  });

  it("toggles grouping off from on", () => {
    const [, group] = menuOf({});

    if (group?.type !== "action") throw new Error("not an action");
    group.onPress();
    expect(base.onGrouped).toHaveBeenCalledWith(false);
  });

  it("turns keeping the screen on from off, in both views", () => {
    for (const view of ["store", "recipe"] as const) {
      const row = menuOf({ view }).find(
        (item) => item.type === "action" && item.label === "groceries.page.keepScreenOn"
      );

      if (row?.type !== "action") throw new Error("not an action");
      expect(row.state).toBe("off");
      row.onPress();
      expect(base.onKeepScreenOn).toHaveBeenLastCalledWith(true);
    }
  });

  it("checks only the view mode and the switches: Manage stores and Clear list never take a check", () => {
    const root = rootOf({});
    const [viewMode, , , manageStores, clear] = root.items;

    // A single-selection menu checks whichever action was tapped last.
    expect(root.multiselectable).toBe(true);
    expect(manageStores).not.toHaveProperty("state");
    expect(clear).toMatchObject({ type: "submenu", multiselectable: true });
    // The view mode stays one choice, each row with its own state.
    expect(viewMode).toMatchObject({ type: "submenu" });
    expect(viewMode).not.toHaveProperty("multiselectable");
    if (viewMode?.type !== "submenu") throw new Error("not a submenu");
    expect(viewMode.items.map((row) => (row.type === "action" ? row.state : null))).toEqual([
      "on",
      "off",
    ]);
  });
});
