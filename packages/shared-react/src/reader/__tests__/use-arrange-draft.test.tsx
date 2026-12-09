import type { ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { DevicePreferences } from "@norish/shared/contracts/zod/device-preferences";
import { PlatformProvider } from "@norish/shared-react/platform";
import { fakePlatformAdapter } from "@norish/shared-react/platform/testing";
import {
  DevicePreferencesDraftProvider,
  useArrangeDraft,
  useArrangedSections,
  useDevicePreference,
} from "@norish/shared-react/reader";
import { DEVICE_PREFERENCE_DEFAULTS } from "@norish/shared/contracts/zod/device-preferences";

import { resetTRPCFake, serveTRPC } from "../../trpc/testing";

vi.mock("../../trpc", async () => (await import("../../trpc/testing")).mockTRPC());

type Write = { kind: string; preferences: Partial<DevicePreferences> };

let writes: Write[];
let desktop: DevicePreferences;

function wrapper({ children }: { children: ReactNode }) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { networkMode: "always", retry: 0 } },
  });

  return (
    <QueryClientProvider client={client}>
      <PlatformProvider adapter={fakePlatformAdapter("desktop")}>
        <DevicePreferencesDraftProvider>{children}</DevicePreferencesDraftProvider>
      </PlatformProvider>
    </QueryClientProvider>
  );
}

function arranging() {
  return renderHook(
    () => ({
      arrange: useArrangeDraft(),
      page: useArrangedSections("desktop"),
      shared: useArrangedSections("desktop", { shared: true }),
      color: useDevicePreference("recipePageColor")[0],
    }),
    { wrapper }
  );
}

beforeEach(() => {
  writes = [];
  desktop = DEVICE_PREFERENCE_DEFAULTS;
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
  it("keeps a Share Link's sections at the default order while the page is rearranged", () => {
    const { result } = arranging();
    const link = result.current.shared;

    act(() => result.current.arrange.begin());
    act(() => result.current.arrange.moveTo("nutrition", 1, 0));

    expect(result.current.page).not.toEqual(link);
    expect(result.current.shared).toEqual(link);
  });

  it("shows the page a draft as it is made, and Cancel puts the stored page back", () => {
    const { result } = arranging();
    const stored = result.current.page;

    act(() => result.current.arrange.begin());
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

  it("writes the order, the Hidden Items and the colour on Save, for this kind", async () => {
    const { result } = arranging();

    act(() => result.current.arrange.begin());
    act(() => result.current.arrange.moveTo("nutrition", 1, 0));
    act(() => result.current.arrange.setShown("notes", false));
    act(() => result.current.arrange.save());

    await waitFor(() => expect(writes).toHaveLength(3));
    const written = Object.assign(
      {},
      ...writes.map((write) => write.preferences)
    ) as Partial<DevicePreferences>;

    expect(writes.every((write) => write.kind === "desktop")).toBe(true);
    expect(written.hiddenItems).toEqual(["notes"]);
    expect(written.sectionOrder?.right[0]).toBe("nutrition");
    expect(result.current.page[1]?.[0]).toBe("nutrition");
  });
});
