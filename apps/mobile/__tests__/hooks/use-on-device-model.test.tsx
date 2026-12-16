// @vitest-environment jsdom
import type { AppleModelAvailability } from "@react-native-ai/apple";
import { renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { fakeAppleModel } from "../mocks/apple-model";

const apple = vi.hoisted(() => ({ fake: null as ReturnType<typeof fakeAppleModel> | null }));

vi.mock("@react-native-ai/apple", async () => {
  const { fakeAppleModel: fake } = await import("../mocks/apple-model");

  apple.fake = fake();

  return apple.fake.module;
});
vi.mock("react-native", () => ({
  Platform: { OS: "ios" },
  AppState: { addEventListener: () => ({ remove: () => {} }) },
}));

const { useOnDeviceModel } = await import("@/hooks/use-on-device-model");

await import("@react-native-ai/apple");
const model = apple.fake!.state;

/** Where the hook lands for `locale`, once known. */
async function stateFor(locale = "en", wanted = true) {
  const { result } = renderHook(() => useOnDeviceModel(locale, wanted));

  if (wanted) await waitFor(() => expect(result.current).not.toBeNull());

  return result.current;
}

describe("useOnDeviceModel", () => {
  beforeEach(() => {
    Object.assign(model, { ios: true, supportsLocale: true, locales: [] });
  });

  it.each<[AppleModelAvailability, boolean, string]>([
    ["available", true, "ready"],
    ["available", false, "language"],
    ["appleIntelligenceNotEnabled", true, "off"],
    ["modelNotReady", true, "downloading"],
    ["deviceNotEligible", true, "elsewhere"],
    ["unknown", true, "elsewhere"],
  ])("reads %s, the language read: %s, as %s", async (availability, supportsLocale, state) => {
    Object.assign(model, { availability, supportsLocale });
    expect(await stateFor("nl")).toBe(state);
    expect(model.locales).toEqual(["nl"]);
  });

  it("reads an iPhone before iOS 26 as one where the model runs nowhere", async () => {
    model.ios = false;
    expect(await stateFor()).toBe("elsewhere");
  });

  it("asks nothing while not wanted, the preference off", async () => {
    expect(await stateFor("en", false)).toBeNull();
    expect(model.locales).toEqual([]);
  });
});
