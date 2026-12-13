// @vitest-environment jsdom
import path from "node:path";
import { askNotificationPermission, usePantryPermission } from "@/lib/notification-permission";
import {
  clearPantryNotificationsExcept,
  expiryMessage,
  syncPantryNotifications,
} from "@/lib/pantry-notifications";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { createIntl } from "react-intl";
import { afterEach, describe, expect, it, vi } from "vitest";

import { LOCALE_CATALOG } from "@norish/i18n/locales";

import { readJson } from "../read-json";

type Request = { identifier: string; content: { title: string; body: string } };
const pending = new Map<string, Request>();
let status = "undetermined";
const request = vi.fn(async () => {
  status = "granted";
});
const schedule = vi.fn(async (item: Request) => pending.set(item.identifier, item));
const cancel = vi.fn(async (id: string) => pending.delete(id));

vi.mock("expo-notifications", () => ({
  SchedulableTriggerInputTypes: { DATE: "date" },
  getPermissionsAsync: async () => ({
    status,
    granted: status === "granted",
    canAskAgain: status !== "denied",
  }),
  requestPermissionsAsync: () => request(),
  getPresentedNotificationsAsync: async () => [],
  getAllScheduledNotificationsAsync: async () => [...pending.values()],
  cancelScheduledNotificationAsync: (id: string) => cancel(id),
  scheduleNotificationAsync: (item: Request) => schedule(item),
}));

function language(locale: string) {
  const messages = readJson(
    path.join(__dirname, "../../../../packages/i18n/src/messages", locale, "groceries.json")
  );

  return createIntl({
    locale,
    messages: {
      "groceries.page.pantry": String(messages.page.pantry),
      "groceries.pantry.expiryTomorrow": String(messages.pantry.expiryTomorrow),
    },
    onError: (error) => {
      throw error;
    },
  });
}

afterEach(() => {
  cleanup();
  status = "undetermined";
  vi.clearAllMocks();
  pending.clear();
});

describe("Pantry permission", () => {
  it("waits for a signed-in household with the switch on and dated stock", async () => {
    const initialProps: { id?: string; enabled: boolean; dated: boolean } = {
      enabled: true,
      dated: true,
    };
    const { rerender } = renderHook(
      ({ id, enabled, dated }: typeof initialProps) => usePantryPermission(id, enabled, dated),
      { initialProps }
    );

    rerender({ id: "h", enabled: false, dated: true });
    rerender({ id: "h", enabled: false, dated: false });
    await act(async () => {});
    expect(request).not.toHaveBeenCalled();
    rerender({ id: "h", enabled: true, dated: true });
    await waitFor(() => expect(request).toHaveBeenCalledTimes(1));
  });

  it("does not interrupt a session for a housemate's later change", async () => {
    const { rerender } = renderHook((dated: boolean) => usePantryPermission("h", true, dated), {
      initialProps: false,
    });

    rerender(true);
    await act(async () => {});
    expect(request).not.toHaveBeenCalled();
  });

  it("asks on a dated save and shares one answer with a timer", async () => {
    const { result } = renderHook(() => usePantryPermission("h", true, false));

    act(() => result.current());
    await waitFor(() => expect(request).toHaveBeenCalledTimes(1));
    await askNotificationPermission();
    expect(request).toHaveBeenCalledTimes(1);
  });

  it.each(["granted", "denied"])("respects a timer's earlier answer of %s", async (answer) => {
    status = answer;
    renderHook(() => usePantryPermission("h", true, true));
    await askNotificationPermission();
    expect(request).not.toHaveBeenCalled();
  });
});

describe("Pantry notifications", () => {
  it("clears the former household before the new Pantry is available", async () => {
    const keep = ["timer:t@1", "pantry-expiry:current@1"];

    for (const identifier of [...keep, "pantry-expiry:former@1"]) {
      pending.set(identifier, { identifier, content: { title: "", body: "" } });
    }
    await clearPantryNotificationsExcept("current");
    expect([...pending.keys()]).toEqual(keep);
  });

  it("replaces only changed days, leaves timers alone and removes reminders on revocation", async () => {
    status = "granted";
    const timer = { identifier: "timer:t@1", content: { title: "Tea", body: "Done" } };
    const milk = {
      name: "milk",
      localeNames: { nl: "melk" },
      expiryDate: "2099-12-14",
      runOut: false,
    };
    const stock = { household: "h", intl: language("en"), entries: [milk] };

    pending.set(timer.identifier, timer);
    await syncPantryNotifications(stock);
    await syncPantryNotifications(stock);
    expect(schedule).toHaveBeenCalledTimes(1);
    expect(cancel).not.toHaveBeenCalled();
    await syncPantryNotifications({ ...stock, intl: language("nl") });
    expect(cancel).toHaveBeenCalledTimes(1);
    expect(schedule.mock.calls[1]?.[0].content.body).toBe("Melk is nog tot morgen houdbaar");
    await syncPantryNotifications({ ...stock, household: "other" });
    expect([...pending.keys()]).toContainEqual(expect.stringMatching(/^pantry-expiry:other@/));
    status = "denied";
    await syncPantryNotifications(stock);
    expect([...pending.values()]).toEqual([timer]);
  });

  it.each(Object.keys(LOCALE_CATALOG))("formats one, two and many foods in %s", (locale) => {
    const intl = language(locale);
    const foods = ["bread", "milk", "salt"];

    for (const count of [1, 2, 3]) {
      const sentence = expiryMessage(intl, foods.slice(0, count));

      expect(sentence).not.toMatch(/[{}#]/);
      for (const name of foods.slice(0, count)) expect(sentence.toLowerCase()).toContain(name);
    }
  });

  it("uses the list and the matching verb", () => {
    expect(expiryMessage(language("en"), ["milk"])).toBe("Milk expires tomorrow");
    expect(expiryMessage(language("en"), ["bread", "milk"])).toBe("Bread and milk expire tomorrow");
    expect(expiryMessage(language("nl"), ["brood", "melk", "kaas"])).toBe(
      "Brood, melk en kaas zijn nog tot morgen houdbaar"
    );
  });
});
