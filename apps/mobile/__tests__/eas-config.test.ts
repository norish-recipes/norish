import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { describe, expect, it } from "vitest";

const require = createRequire(import.meta.url);
const read = (path: string) => JSON.parse(readFileSync(new URL(path, import.meta.url), "utf8"));
const { expo } = read("../app.json");
const eas = read("../eas.json");

describe("App Store build config", () => {
  it("keeps the build number remote and incremented on production", () => {
    expect(eas.cli.appVersionSource).toBe("remote");
    expect(eas.build.production.autoIncrement).toBe(true);
    expect(Object.keys(eas.submit.production.ios)).toEqual(["appleId", "ascAppId", "appleTeamId"]);
  });

  it("declares exempt encryption", () => {
    expect(expo.ios.config.usesNonExemptEncryption).toBe(false);
  });

  it("keeps the app, widgets and share extension on one bundle id and App Group", () => {
    const group = "group.dev.norish.app";
    const widgets = expo.plugins.find((p: unknown) => Array.isArray(p) && p[0] === "expo-widgets");
    const share = require("../targets/share/expo-target.config.js")(expo);

    expect(expo.ios.bundleIdentifier).toBe("dev.norish.app");
    expect(widgets[1]).toMatchObject({
      bundleIdentifier: "dev.norish.app.widgets",
      groupIdentifier: group,
    });
    expect(share.bundleIdentifier).toBe(".share");
    expect(share.entitlements["com.apple.security.application-groups"]).toEqual([group]);
    expect(expo.ios.entitlements["com.apple.security.application-groups"]).toEqual([group]);
  });

  it("strips the dev-launcher local-network keys from non-debug builds", () => {
    const launcher = require.resolve("expo-dev-launcher/plugin/build/withDevLauncher.js", {
      paths: [require.resolve("expo-dev-client/package.json")],
    });
    const source = readFileSync(launcher, "utf8");

    expect(source).toContain("Strip Local Network Keys for Release");
    expect(source).toContain('"$IS_DEBUG_BUILD" != "1"');
  });
});
