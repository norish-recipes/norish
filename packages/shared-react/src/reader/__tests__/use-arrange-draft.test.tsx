import type { ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, render, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type {
  DeviceKind,
  DevicePreferences,
} from "@norish/shared/contracts/zod/device-preferences";
import { PlatformProvider } from "@norish/shared-react/platform";
import { fakePlatformAdapter } from "@norish/shared-react/platform/testing";
import {
  arrangedSections,
  DevicePreferencesDraftProvider,
  useArrangeDraft,
  useArrangedSections,
  useDevicePreference,
} from "@norish/shared-react/reader";
import {
  DEFAULT_SECTION_ORDER,
  DEVICE_PREFERENCE_DEFAULTS,
} from "@norish/shared/contracts/zod/device-preferences";

import { keyOf, resetTRPCFake, serveTRPC } from "../../trpc/testing";

vi.mock("../../trpc", async () => (await import("../../trpc/testing")).mockTRPC());

type Write = { kind: string; preferences: Partial<DevicePreferences> };

let writes: Write[];
let desktop: DevicePreferences;
let client: QueryClient;
let pageKey: string;

function wrapper({ children }: { children: ReactNode }) {
  return (
    <QueryClientProvider client={client}>
      <PlatformProvider adapter={fakePlatformAdapter("desktop")}>
        <DevicePreferencesDraftProvider pageKey={pageKey}>
          {children}
        </DevicePreferencesDraftProvider>
      </PlatformProvider>
    </QueryClientProvider>
  );
}

function arranging(pageKind: DeviceKind = "desktop") {
  return renderHook(
    () => ({
      arrange: useArrangeDraft(pageKind),
      page: useArrangedSections(pageKind),
      shared: useArrangedSections(pageKind, { shared: true }),
      color: useDevicePreference("recipePageColor")[0],
    }),
    { wrapper }
  );
}

/** Another tab or device changes the reader's choices while the panel is open. */
function changedElsewhere(change: Partial<DevicePreferences>) {
  desktop = { ...desktop, ...change };
  act(() => {
    client.setQueryData(keyOf("user.getDevicePreferences"), {
      phone: DEVICE_PREFERENCE_DEFAULTS,
      desktop,
    });
  });
}

/** Opens the panel once the stored choices have loaded, as the menu offers it. */
async function begun(result: ReturnType<typeof arranging>["result"]) {
  await storedLoaded();
  act(() => result.current.arrange.begin());
}

async function storedLoaded() {
  await waitFor(() =>
    expect(client.getQueryData(keyOf("user.getDevicePreferences"))).toBeDefined()
  );
}

function written(): Partial<DevicePreferences> {
  return Object.assign({}, ...writes.map((write) => write.preferences));
}

beforeEach(() => {
  writes = [];
  desktop = DEVICE_PREFERENCE_DEFAULTS;
  pageKey = "recipe-a";
  client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { networkMode: "always", retry: 0 } },
  });
  resetTRPCFake();
  serveTRPC((path, input) => {
    if (path === "user.getDevicePreferences") {
      return Promise.resolve({
        phone: DEVICE_PREFERENCE_DEFAULTS,
        desktop,
      });
    }
    const write = input as Write;

    writes.push(write);
    desktop = { ...desktop, ...write.preferences };

    return Promise.resolve({ success: true });
  });
});

describe("useArrangeDraft", () => {
  it("keeps a Share Link's sections at the default order while the page is rearranged", async () => {
    const { result } = arranging();
    const link = result.current.shared;

    await begun(result);
    act(() => result.current.arrange.moveTo("nutrition", 1, 0));

    expect(result.current.page).not.toEqual(link);
    expect(result.current.shared).toEqual(link);
  });

  it("shows the page a draft as it is made, and Cancel puts the stored page back", async () => {
    const { result } = arranging();
    const stored = result.current.page;

    await begun(result);
    act(() => result.current.arrange.moveTo("nutrition", 1, 0));
    act(() => result.current.arrange.setShown("notes", false));
    act(() => result.current.arrange.setColor("theme"));

    expect(result.current.page[1]?.[0]).toBe("nutrition");
    expect(result.current.page.flat()).not.toContain("notes");
    expect(result.current.color).toBe("theme");

    act(() => result.current.arrange.cancel());

    expect(result.current.page).toEqual(stored);
    expect(result.current.color).toBe("dish");
    expect(writes).toEqual([]);
  });

  it("writes the changed order, Hidden Items and colour on Save, for this kind", async () => {
    const { result } = arranging();

    await begun(result);
    act(() => result.current.arrange.moveTo("nutrition", 1, 0));
    act(() => result.current.arrange.setShown("notes", false));
    act(() => result.current.arrange.setColor("theme"));
    await act(() => result.current.arrange.save());

    await waitFor(() => expect(writes).toHaveLength(1));

    expect(writes[0]?.kind).toBe("desktop");
    expect(written().hiddenItems).toEqual(["notes"]);
    expect(written().sectionOrder?.right[0]).toBe("nutrition");
    expect(written().recipePageColor).toBe("theme");
    expect(result.current.page[1]?.[0]).toBe("nutrition");
  });

  it("arranges the layout on screen: a desktop reader's phone page saves the list", async () => {
    const { result } = arranging("phone");

    expect(result.current.arrange.columns).toHaveLength(1);

    await begun(result);
    act(() => result.current.arrange.moveTo("nutrition", 0, 0));
    await act(() => result.current.arrange.save());

    await waitFor(() => expect(writes).toHaveLength(1));

    const order = written().sectionOrder;

    expect(order?.list[0]).toBe("nutrition");
    expect(order?.left).toEqual(DEVICE_PREFERENCE_DEFAULTS.sectionOrder.left);
    expect(order?.right).toEqual(DEVICE_PREFERENCE_DEFAULTS.sectionOrder.right);
    expect(result.current.page.flat()[0]).toBe("nutrition");
  });

  describe("writes nothing when nothing changed", () => {
    // A real colour change after the no-op Save settles the queue: any earlier write would show.
    async function onlyTheColourIsWritten(result: ReturnType<typeof arranging>["result"]) {
      await begun(result);
      act(() => result.current.arrange.setColor("theme"));
      await act(() => result.current.arrange.save());

      await waitFor(() => expect(writes).toHaveLength(1));

      expect(writes[0]?.preferences).toEqual({ recipePageColor: "theme" });
    }

    it("on an untouched Save", async () => {
      const { result } = arranging();

      await begun(result);
      await act(() => result.current.arrange.save());

      await onlyTheColourIsWritten(result);
    });

    it("on a section moved and moved back", async () => {
      const { result } = arranging();
      const start = result.current.arrange.columns;
      const home = start.findIndex((column) => column.includes("nutrition"));

      await begun(result);
      act(() => result.current.arrange.moveTo("nutrition", 1 - home, 0));
      act(() =>
        result.current.arrange.moveTo("nutrition", home, start[home]!.indexOf("nutrition"))
      );
      await act(() => result.current.arrange.save());

      await onlyTheColourIsWritten(result);
    });

    it("on a switch flipped and flipped back", async () => {
      const { result } = arranging();

      await begun(result);
      act(() => result.current.arrange.setShown("notes", false));
      act(() => result.current.arrange.setShown("notes", true));
      await act(() => result.current.arrange.save());

      await onlyTheColourIsWritten(result);
    });

    describe("for a reader who never arranged", () => {
      beforeEach(() => {
        desktop = { ...desktop, sectionOrder: { list: [], left: [], right: [] } };
      });

      it("on a section moved and moved back", async () => {
        const { result } = arranging();

        await storedLoaded();
        const start = result.current.arrange.columns;
        const home = start.findIndex((column) => column.includes("nutrition"));

        await begun(result);
        act(() => result.current.arrange.moveTo("nutrition", 1 - home, 0));
        act(() =>
          result.current.arrange.moveTo("nutrition", home, start[home]!.indexOf("nutrition"))
        );
        await act(() => result.current.arrange.save());

        await onlyTheColourIsWritten(result);
      });

      it("on Reset while the page shows the defaults", async () => {
        const { result } = arranging();

        await storedLoaded();

        await begun(result);
        act(() => result.current.arrange.reset());
        await act(() => result.current.arrange.save());

        await onlyTheColourIsWritten(result);
      });

      it("once for one real move", async () => {
        const { result } = arranging();

        await storedLoaded();

        await begun(result);
        act(() => result.current.arrange.moveTo("nutrition", 1, 0));
        await act(() => result.current.arrange.save());

        await waitFor(() => expect(writes).toHaveLength(1));

        expect(written().sectionOrder?.right[0]).toBe("nutrition");
      });
    });
  });

  it("keeps a Hidden Item stored elsewhere while the panel was open", async () => {
    const { result } = arranging();

    await begun(result);
    changedElsewhere({ hiddenItems: ["favorites", "mystery"] });
    act(() => result.current.arrange.setShown("notes", false));
    await act(() => result.current.arrange.save());

    await waitFor(() => expect(writes).toHaveLength(1));

    expect(written().hiddenItems).toEqual(["notes", "favorites", "mystery"]);
  });

  it("keeps a section name stored elsewhere while the panel was open", async () => {
    const { result } = arranging();
    const order = DEVICE_PREFERENCE_DEFAULTS.sectionOrder;

    await begun(result);
    changedElsewhere({ sectionOrder: { ...order, right: [...order.right, "newer-section"] } });
    act(() => result.current.arrange.moveTo("nutrition", 1, 0));
    await act(() => result.current.arrange.save());

    await waitFor(() => expect(writes).toHaveLength(1));

    expect(written().sectionOrder?.right).toContain("newer-section");
    expect(written().sectionOrder?.right[0]).toBe("nutrition");
  });

  it("offers no draft until the stored choices have loaded", async () => {
    desktop = { ...desktop, hiddenItems: ["notes"] };
    const { result } = arranging();

    expect(result.current.arrange.loaded).toBe(false);
    act(() => result.current.arrange.begin());
    act(() => result.current.arrange.moveTo("nutrition", 1, 0));
    await await act(() => result.current.arrange.save());
    await waitFor(() => expect(result.current.arrange.loaded).toBe(true));

    expect(writes).toEqual([]);
    expect(result.current.page.flat()).not.toContain("notes");
  });

  it("writes the default order and every section on Reset and Save, whatever changed meanwhile", async () => {
    const { result } = arranging();

    await begun(result);
    changedElsewhere({
      hiddenItems: ["notes"],
      sectionOrder: { list: [], left: ["source"], right: ["nutrition", "steps"] },
    });
    act(() => result.current.arrange.reset());
    await await act(() => result.current.arrange.save());

    await waitFor(() => expect(writes).toHaveLength(1));
    expect(written().hiddenItems).toEqual([]);
    expect(arrangedSections("desktop", written().sectionOrder!, [])).toEqual(
      arrangedSections("desktop", DEFAULT_SECTION_ORDER, [])
    );
  });

  it("keeps both of two edits made before a render", async () => {
    const { result } = arranging();

    await begun(result);
    act(() => {
      result.current.arrange.moveTo("nutrition", 1, 0);
      result.current.arrange.setShown("notes", false);
      result.current.arrange.setColor("theme");
    });

    expect(result.current.page[1]?.[0]).toBe("nutrition");
    expect(result.current.page.flat()).not.toContain("notes");
    expect(result.current.color).toBe("theme");
  });

  it("keeps the draft and reports a Save the server refuses", async () => {
    serveTRPC((path) =>
      path === "user.getDevicePreferences"
        ? Promise.resolve({ phone: DEVICE_PREFERENCE_DEFAULTS, desktop })
        : Promise.reject(new Error("BAD_REQUEST"))
    );
    const { result } = arranging();

    await begun(result);
    act(() => result.current.arrange.moveTo("nutrition", 1, 0));
    let saved: boolean | undefined;

    await act(async () => {
      saved = await result.current.arrange.save();
    });

    expect(saved).toBe(false);
    expect(result.current.page[1]?.[0]).toBe("nutrition");
  });

  describe("after a Save the server refused, with no read to put it back", () => {
    let refusing: boolean;

    beforeEach(() => {
      refusing = true;
      desktop = { ...desktop, hiddenItems: ["notes"] };
      let reads = 0;

      serveTRPC((path, input) => {
        if (path === "user.getDevicePreferences") {
          reads += 1;

          return reads === 1
            ? Promise.resolve({ phone: DEVICE_PREFERENCE_DEFAULTS, desktop })
            : Promise.reject(new Error("unreachable"));
        }
        if (refusing) return Promise.reject(new Error("BAD_REQUEST"));
        writes.push(input as Write);

        return Promise.resolve({ success: true });
      });
    });

    it("sends a Reset again on the next Save", async () => {
      const { result } = arranging();

      await begun(result);
      act(() => result.current.arrange.reset());
      let saved: boolean | undefined;

      await act(async () => {
        saved = await result.current.arrange.save();
      });
      expect(saved).toBe(false);
      // TanStack's notifications wait for the next task.
      await act(() => new Promise((resolve) => setTimeout(resolve, 0)));

      refusing = false;
      await act(async () => {
        saved = await result.current.arrange.save();
      });

      expect(saved).toBe(true);
      expect(written().hiddenItems).toEqual([]);
    });

    it("shows the stored page at once on Cancel", async () => {
      const { result } = arranging();

      await begun(result);
      const stored = result.current.page;

      act(() => result.current.arrange.setShown("notes", true));
      await act(async () => {
        await result.current.arrange.save();
      });
      act(() => result.current.arrange.cancel());

      expect(result.current.page).toEqual(stored);
    });
  });

  it("counts a Save queued while Offline as saved", async () => {
    serveTRPC((path) =>
      path === "user.getDevicePreferences"
        ? Promise.resolve({ phone: DEVICE_PREFERENCE_DEFAULTS, desktop })
        : Promise.reject(new TypeError("fetch failed"))
    );
    const { result } = arranging();

    await begun(result);
    act(() => result.current.arrange.moveTo("nutrition", 1, 0));
    let saved: boolean | undefined;

    await act(async () => {
      saved = await result.current.arrange.save();
    });

    expect(saved).toBe(true);
    expect(result.current.page[1]?.[0]).toBe("nutrition");
  });

  it("drops the draft when the page goes to another recipe", async () => {
    const { result, rerender } = arranging();
    const stored = result.current.page;

    await begun(result);
    act(() => result.current.arrange.moveTo("nutrition", 1, 0));
    expect(result.current.page).not.toEqual(stored);

    pageKey = "recipe-b";
    rerender();

    expect(result.current.page).toEqual(stored);
  });

  it("re-renders a reader of another key not at all while a section is dragged", async () => {
    let renders = 0;
    let arrange: ReturnType<typeof useArrangeDraft> | undefined;

    function Color() {
      useDevicePreference("recipePageColor");
      renders += 1;

      return null;
    }
    function Panel() {
      arrange = useArrangeDraft("desktop");

      return null;
    }

    render(
      <>
        <Color />
        <Panel />
      </>,
      { wrapper }
    );
    await storedLoaded();
    act(() => arrange?.begin());
    const before = renders;

    act(() => arrange?.moveTo("nutrition", 1, 0));
    act(() => arrange?.setShown("notes", false));

    expect(renders).toBe(before);
  });
});
