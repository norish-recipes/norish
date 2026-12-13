// @vitest-environment jsdom
import { askNotificationPermission } from "@/lib/notification-permission";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { usePantryPermission } from "../hooks/use-pantry-permission";

let status = "undetermined";
let canAskAgain = true;
const request = vi.fn(async () => {
  status = "granted";
});

vi.mock("expo-notifications", () => ({
  getPermissionsAsync: async () => ({ status, granted: status === "granted", canAskAgain }),
  requestPermissionsAsync: () => request(),
}));

afterEach(() => {
  cleanup();
  status = "undetermined";
  canAskAgain = true;
  request.mockClear();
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
    canAskAgain = false;
    renderHook(() => usePantryPermission("h", true, true));
    await askNotificationPermission();
    expect(request).not.toHaveBeenCalled();
  });
});
