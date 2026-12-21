import type { HeaderItem, MenuItem } from "@/lib/header-item";
import type { IntlShape } from "react-intl";

import type { GroceryViewMode } from "@norish/shared/contracts/zod/device-preferences";

/** The gear as a native bar menu: view mode, grouping, Manage stores and Clear list. */
export function listSettingsItem(
  intl: IntlShape,
  {
    view,
    grouped,
    canClear,
    onManageStores,
    reminders,
    onView,
    onGrouped,
    onClear,
  }: {
    view: GroceryViewMode;
    grouped: boolean;
    canClear: boolean;
    onManageStores: () => void;
    /** Apple Reminders sync, iOS only: the list it syncs with, or null while off. */
    reminders?: { syncedList: string | null; onPress: () => void };
    onView: (view: GroceryViewMode) => void;
    onGrouped: (grouped: boolean) => void;
    onClear: () => void;
  }
): HeaderItem {
  const text = (id: string) => intl.formatMessage({ id });
  const label = text("groceries.mobile.listSettings");

  // The bar menu has no separator: an inline submenu is its section, and its label is required.
  const clearSection: MenuItem = {
    type: "submenu",
    inline: true,
    label: "",
    multiselectable: true,
    items: [
      {
        type: "action",
        label: text("groceries.page.clearList"),
        icon: { type: "sfSymbol", name: "trash" },
        destructive: true,
        onPress: onClear,
      },
    ],
  };
  const grouping: MenuItem[] =
    view === "store"
      ? [
          {
            type: "action",
            label: text("groceries.page.groupIngredients"),
            state: grouped ? "on" : "off",
            onPress: () => onGrouped(!grouped),
          },
        ]
      : [];

  const remindersItem: MenuItem[] = reminders
    ? [
        {
          type: "action",
          label: reminders.syncedList
            ? intl.formatMessage(
                { id: "groceries.mobile.reminders.syncing" },
                { list: reminders.syncedList }
              )
            : text("groceries.mobile.reminders.sync"),
          icon: {
            type: "sfSymbol",
            name: reminders.syncedList ? "checklist.checked" : "checklist",
          },
          onPress: reminders.onPress,
        },
      ]
    : [];

  return {
    type: "menu",
    label,
    accessibilityLabel: label,
    identifier: "groceries-settings",
    icon: { type: "sfSymbol", name: "gearshape" },
    // Single selection (the default) would check Manage stores or Clear list once tapped; the
    // view mode stays a single choice in its own submenu.
    menu: {
      multiselectable: true,
      items: [
        {
          type: "submenu",
          inline: true,
          label: text("groceries.mobile.viewMode"),
          items: [
            {
              type: "action",
              label: text("groceries.mobile.viewByStore"),
              state: view === "store" ? "on" : "off",
              onPress: () => onView("store"),
            },
            {
              type: "action",
              label: text("groceries.mobile.viewByRecipe"),
              state: view === "recipe" ? "on" : "off",
              onPress: () => onView("recipe"),
            },
          ],
        },
        ...grouping,
        {
          type: "action",
          label: text("groceries.mobile.manageStores"),
          onPress: onManageStores,
        },
        ...remindersItem,
        ...(canClear ? [clearSection] : []),
      ],
    },
  };
}
