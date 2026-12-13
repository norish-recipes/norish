import { askNotificationPermission } from "@/lib/notification-permission";
import { beforeEach, describe, expect, it, vi } from "vitest";

const current = { status: "undetermined", granted: false, canAskAgain: true };
const request = vi.fn(async () => {});

vi.mock("expo-notifications", () => ({
  getPermissionsAsync: async () => current,
  requestPermissionsAsync: () => request(),
}));

describe("askNotificationPermission", () => {
  beforeEach(() => request.mockClear());

  it("asks while the system may, also where it reports denied before anyone was asked", async () => {
    Object.assign(current, { status: "denied", granted: false, canAskAgain: true });
    await askNotificationPermission();
    expect(request).toHaveBeenCalledTimes(1);
  });

  it.each([
    { status: "granted", granted: true, canAskAgain: true },
    { status: "denied", granted: false, canAskAgain: false },
  ])("does not ask once $status", async (answer) => {
    Object.assign(current, answer);
    await askNotificationPermission();
    expect(request).not.toHaveBeenCalled();
  });
});
