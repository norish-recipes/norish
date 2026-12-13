// @vitest-environment jsdom
import type { ReactNode } from "react";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { IntlProvider } from "react-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { usePantryMutations } from "@norish/shared-react/groceries";
import { keyOf } from "@norish/shared-react/platform/testing";
import {
  DEVICE_PREFERENCE_DEFAULTS,
  deviceBlocks,
} from "@norish/shared/contracts/zod/device-preferences";
import { addDays, dateKey } from "@norish/shared/lib/helpers";

import { fakeServer } from "../../../../__tests__/mocks/fake-server";

type Request = { identifier: string; content: { title: string; body: string } };

const native = vi.hoisted(() => ({
  granted: true,
  pending: new Map<string, { identifier: string }>(),
  foreground: new Set<(state: string) => void>(),
}));
const asked = vi.hoisted(() => vi.fn(async () => {}));

vi.mock("react-native", () => ({
  Platform: { OS: "ios", isPad: false },
  AppState: {
    addEventListener: (_type: "change", listener: (state: string) => void) => {
      native.foreground.add(listener);

      return { remove: () => native.foreground.delete(listener) };
    },
  },
}));
vi.mock("expo-notifications", () => ({
  SchedulableTriggerInputTypes: { DATE: "date" },
  getPermissionsAsync: async () => ({ granted: native.granted, canAskAgain: true }),
  requestPermissionsAsync: asked,
  getPresentedNotificationsAsync: async () => [],
  getAllScheduledNotificationsAsync: async () => [...native.pending.values()],
  cancelScheduledNotificationAsync: async (id: string) => void native.pending.delete(id),
  scheduleNotificationAsync: async (item: Request) =>
    void native.pending.set(item.identifier, item),
}));

const { usePantryNotifications } = await import("../hooks/use-pantry-notifications");

const PANTRY = keyOf("pantry.list");
const HOUSEHOLD = keyOf("households.get");
const PREFERENCES = keyOf("user.getDevicePreferences");
const food = (name: string, expiryDate: string | null = "2099-12-18") => ({
  id: name,
  name,
  localeNames: {},
  expiryDate,
  runOut: false,
});
const inHousehold = (id: string) => ({ household: { id, users: [] }, currentUserId: "u" });
const notifying = (pantryExpiryNotifications: boolean) =>
  deviceBlocks({ phone: { ...DEVICE_PREFERENCE_DEFAULTS, pantryExpiryNotifications } });
const messages = {
  "groceries.page.pantry": "Pantry",
  "groceries.pantry.expiryTomorrow": "{foods}",
};

describe("usePantryNotifications", () => {
  const server = {
    household: () => inHousehold("h1"),
    pantry: () => [food("milk")],
    notify: true,
    // Last to answer, so what runs before the switch is known shows.
    switchAfter: () => new Promise<void>((resolve) => setTimeout(resolve, 10)),
  };
  const { switchAfter } = server;
  let app: ReturnType<typeof fakeServer>;

  function render() {
    const useSignedIn = () => {
      usePantryNotifications();

      return usePantryMutations();
    };

    return renderHook(useSignedIn, {
      wrapper: ({ children }: { children: ReactNode }) => (
        <app.Providers>
          <IntlProvider locale="en" messages={messages}>
            {children}
          </IntlProvider>
        </app.Providers>
      ),
    });
  }
  /** Each pending notification's household and text. */
  const planned = () =>
    [...native.pending.values()].map((item) => [
      /^pantry-expiry:(.*)@/.exec(item.identifier)?.[1],
      (item as Request).content.body,
    ]);
  /** Runs what is due after an answer: renders, effects and the promises here, none of them timed. */
  const turns = async () => {
    for (let turn = 0; turn < 3; turn++) await act(() => new Promise((next) => setTimeout(next)));
  };
  const settle = async () => {
    await waitFor(() => expect(app.queryClient.isFetching()).toBe(0));
    await turns();
  };
  const set = (key: readonly unknown[], data: unknown) =>
    act(async () => void app.queryClient.setQueryData(key, data));

  beforeEach(() => {
    Object.assign(server, {
      household: () => inHousehold("h1"),
      pantry: () => [food("milk")],
      notify: true,
      switchAfter,
    });
    app = fakeServer({
      "households.get": () => server.household(),
      "pantry.list": () => server.pantry(),
      "pantry.add": (input) => (input as { id: string }).id,
      "user.getDevicePreferences": () => server.switchAfter().then(() => notifying(server.notify)),
    });
  });
  afterEach(() => {
    cleanup();
    native.pending.clear();
    native.granted = true;
    asked.mockClear();
  });

  it("plans again when the Pantry changes", async () => {
    render();
    await waitFor(() => expect(planned()).toEqual([["h1", "Milk"]]));

    await set(PANTRY, [food("milk"), food("bread")]);
    await waitFor(() => expect(planned()).toEqual([["h1", "Bread and milk"]]));
    await set(PANTRY, []);
    await waitFor(() => expect(planned()).toEqual([]));
  });

  it("cancels with the switch off, plans again with it on, and asks only with it on", async () => {
    native.granted = false;
    server.notify = false;
    render();
    await settle();
    expect(asked).not.toHaveBeenCalled();

    await set(PREFERENCES, notifying(true));
    await waitFor(() => expect(asked).toHaveBeenCalledTimes(1));
    native.granted = true;
    await set(PREFERENCES, notifying(false));
    await settle();
    await set(PREFERENCES, notifying(true));
    await waitFor(() => expect(planned()).toEqual([["h1", "Milk"]]));
    await set(PREFERENCES, notifying(false));
    await waitFor(() => expect(planned()).toEqual([]));
  });

  it("plans again when the app returns to the foreground after a grant in Settings", async () => {
    native.granted = false;
    render();
    await settle();
    expect(planned()).toEqual([]);

    native.granted = true;
    act(() => native.foreground.forEach((listener) => listener("background")));
    await settle();
    expect(planned()).toEqual([]);
    act(() => native.foreground.forEach((listener) => listener("active")));
    await waitFor(() => expect(planned()).toEqual([["h1", "Milk"]]));
  });

  it("asks when a dated entry is saved on the phone, and not for an undated one", async () => {
    native.granted = false;
    server.pantry = () => [food("milk", null)];
    const { result } = render();

    await settle();
    await act(async () => void (await result.current.addPantryIngredient("salt")));
    await settle();
    expect(asked).not.toHaveBeenCalled();

    const dated = { expiryDate: "2099-12-18" };

    await act(async () => void (await result.current.addPantryIngredient("bread", "bread", dated)));
    await waitFor(() => expect(asked).toHaveBeenCalled());
  });

  it("leaves what is scheduled alone until the switch is read", async () => {
    const identifier = "pantry-expiry:h1@1";

    native.pending.set(identifier, { identifier });
    const read = Promise.withResolvers<void>();

    server.switchAfter = () => read.promise;
    render();
    await waitFor(() => expect(app.queryClient.getQueryData(PANTRY)).toBeDefined());
    await turns();
    expect([...native.pending.keys()]).toEqual([identifier]);

    server.notify = false;
    read.resolve();
    await waitFor(() => expect(native.pending.size).toBe(0));
  });

  it("plans again once the permission is given", async () => {
    native.granted = false;
    asked.mockImplementationOnce(async () => {
      await new Promise((resolve) => setTimeout(resolve, 10));
      native.granted = true;
    });
    render();

    await waitFor(() => expect(planned()).toEqual([["h1", "Milk"]]));
  });

  it("plans again on a new day, the 31st day with one gone by", async () => {
    const start = new Date(2099, 11, 15, 12);

    // The library's `waitFor` polls on the interval faked here; `vi.waitFor` does not.
    vi.useFakeTimers({ toFake: ["Date", "setInterval", "clearInterval"], now: start });
    try {
      server.pantry = () =>
        Array.from({ length: 31 }, (_, day) =>
          food(`food ${day}`, dateKey(addDays(start, day + 2)))
        );
      render();
      await vi.waitFor(() => expect(planned()).toHaveLength(30));
      expect(planned()).not.toContainEqual(["h1", "Food 30"]);

      vi.setSystemTime(addDays(start, 1, 12));
      act(() => void vi.advanceTimersByTime(60_000));
      await vi.waitFor(() => expect(planned()).toContainEqual(["h1", "Food 30"]));
    } finally {
      vi.useRealTimers();
    }
  });

  it("plans and asks nothing while signed out", async () => {
    native.granted = false;
    server.household = () => {
      throw new Error("signed out");
    };
    render();
    await settle();
    native.granted = true;
    act(() => native.foreground.forEach((listener) => listener("active")));
    await settle();

    expect(asked).not.toHaveBeenCalled();
    expect(planned()).toEqual([]);
  });

  it("never plans the former household's list for the new one, also when its read fails", async () => {
    render();
    await waitFor(() => expect(planned()).toEqual([["h1", "Milk"]]));

    server.pantry = () => {
      throw new Error("down");
    };
    await set(HOUSEHOLD, inHousehold("h2"));
    await act(() => app.queryClient.refetchQueries({ queryKey: PANTRY }));
    act(() => native.foreground.forEach((listener) => listener("active")));
    await settle();
    expect(app.queryClient.getQueryData(PANTRY)).toEqual([food("milk")]);
    expect(planned()).toEqual([]);

    // The Offline Cache empties the former household's reads, then they are read again.
    await act(() => app.queryClient.resetQueries({ queryKey: PANTRY }));
    await settle();
    expect(planned()).toEqual([]);
    server.pantry = () => [food("salt")];
    await act(() => app.queryClient.refetchQueries({ queryKey: PANTRY }));
    await waitFor(() => expect(planned()).toEqual([["h2", "Salt"]]));
  });
});
