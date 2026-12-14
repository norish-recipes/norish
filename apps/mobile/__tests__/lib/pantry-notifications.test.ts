import path from "node:path";
import {
  clearPantryNotificationsExcept,
  expiryMessage,
  syncPantryNotifications,
} from "@/lib/pantry-notifications";
import { createIntl } from "react-intl";
import { afterEach, describe, expect, it, vi } from "vitest";

import { LOCALE_CATALOG } from "@norish/i18n/locales";

import { readJson } from "../read-json";

type Request = { identifier: string; content: { title?: string | null; body: string } };
const pending = new Map<string, Request>();
let granted = true;
const schedule = vi.fn(async (item: Request) => pending.set(item.identifier, item));
const cancel = vi.fn(async (id: string) => pending.delete(id));

vi.mock("expo-notifications", () => ({
  SchedulableTriggerInputTypes: { DATE: "date" },
  getPermissionsAsync: async () => ({ granted }),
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
      "groceries.pantry.expiryTomorrow": String(messages.pantry.expiryTomorrow),
    },
    onError: (error) => {
      throw error;
    },
  });
}

afterEach(() => {
  granted = true;
  vi.clearAllMocks();
  pending.clear();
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

  it("replaces only changed days, leaves timers alone and removes its own on revocation", async () => {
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
    const [request] = schedule.mock.calls[0]!;

    // iOS shows the app's name where no title is sent, and answers null for it.
    expect(request.content.title).toBeUndefined();
    pending.set(request.identifier, { ...request, content: { ...request.content, title: null } });
    await syncPantryNotifications(stock);
    expect(schedule).toHaveBeenCalledTimes(1);
    expect(cancel).not.toHaveBeenCalled();

    // One scheduled with a title, by an older version, is replaced.
    pending.set(request.identifier, {
      ...request,
      content: { ...request.content, title: "Pantry" },
    });
    await syncPantryNotifications(stock);
    expect(pending.get(request.identifier)?.content.title).toBeUndefined();
    expect(schedule).toHaveBeenCalledTimes(2);
    vi.clearAllMocks();
    await syncPantryNotifications({ ...stock, intl: language("nl") });
    expect(cancel).toHaveBeenCalledTimes(1);
    expect(schedule.mock.calls[0]?.[0].content.body).toBe("Nog tot morgen houdbaar: melk");
    await syncPantryNotifications({ ...stock, household: "other" });
    expect([...pending.keys()]).toContainEqual(expect.stringMatching(/^pantry-expiry:other@/));
    granted = false;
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

  it("reads well for one food whose name is a plural, two and many", () => {
    const [en, nl] = [language("en"), language("nl")];

    expect(expiryMessage(en, ["eggs"])).toBe("Expires tomorrow: eggs");
    expect(expiryMessage(nl, ["eieren"])).toBe("Nog tot morgen houdbaar: eieren");
    expect(expiryMessage(en, ["bread", "milk"])).toBe("Bread and milk expire tomorrow");
    expect(expiryMessage(nl, ["ijs", "eieren"])).toBe("Nog tot morgen houdbaar: ijs en eieren");
    expect(expiryMessage(nl, ["brood", "melk", "kaas"])).toBe(
      "Nog tot morgen houdbaar: brood, melk en kaas"
    );
  });
});
