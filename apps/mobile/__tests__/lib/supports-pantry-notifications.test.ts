import { beforeEach, expect, it, vi } from "vitest";

const platform = vi.hoisted(() => ({ OS: "ios", isPad: false }));

vi.mock("react-native", () => ({ Platform: platform }));

beforeEach(() => vi.resetModules());

it.each([
  ["an iPhone", { OS: "ios", isPad: false }, true],
  ["an iPad", { OS: "ios", isPad: true }, false],
  ["Android", { OS: "android", isPad: false }, false],
])("Pantry notifications on %s", async (_, device, supported) => {
  Object.assign(platform, device);
  const { supportsPantryNotifications } = await import("@/lib/preferences/pantry-notifications");

  expect(supportsPantryNotifications).toBe(supported);
});
