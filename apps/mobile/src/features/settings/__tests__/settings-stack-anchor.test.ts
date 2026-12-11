import { describe, expect, it, vi } from "vitest";

vi.mock("@/features/settings/components/settings-stack", () => ({ SettingsStack: () => null }));

describe("the Settings stack", () => {
  it("anchors on the list, so a link to a page has the list under it", async () => {
    const layout = await import("@/app/settings/_layout");

    expect(layout.unstable_settings).toEqual({ anchor: "index" });
  });
});
