import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";

import { readJson } from "./read-json";

const require = createRequire(import.meta.url);
const fromCli = createRequire(
  createRequire(require.resolve("expo/package.json")).resolve("@expo/cli/package.json")
);
const mobile = path.join(__dirname, "..");
const read = (file: string) => readJson(path.join(mobile, file));
const { expo } = read("app.json");
const eas = read("eas.json");

type Introspected = {
  version: string;
  ios: { infoPlist: Record<string, unknown>; privacyManifests?: Record<string, unknown> };
};

/** The iOS config as `expo config --type introspect` evaluates it, with every plugin's mods run. */
async function introspect(profile?: string): Promise<Introspected> {
  const { getPrebuildConfigAsync } = fromCli("@expo/prebuild-config");
  const { compileModsAsync } = fromCli("@expo/config-plugins/build/plugins/mod-compiler.js");
  const before = process.env.EAS_BUILD_PROFILE;

  if (profile) process.env.EAS_BUILD_PROFILE = profile;
  else delete process.env.EAS_BUILD_PROFILE;
  try {
    const { exp } = await getPrebuildConfigAsync(mobile, { platforms: ["ios"] });

    await compileModsAsync(exp, {
      projectRoot: mobile,
      introspect: true,
      platforms: ["ios"],
      assertMissingModProviders: false,
    });

    return exp;
  } finally {
    if (before === undefined) delete process.env.EAS_BUILD_PROFILE;
    else process.env.EAS_BUILD_PROFILE = before;
  }
}

describe("App Store build config", () => {
  it("keeps the build number remote and incremented on production", () => {
    expect(eas.cli.appVersionSource).toBe("remote");
    expect(eas.build.production.autoIncrement).toBe(true);
    expect(eas.build.production.env.EAS_BUILD_PROFILE).toBe("production");
    // eas.json is public: the CLI asks for the Apple ID instead.
    expect(eas.submit.production).toBeDefined();
    expect(eas.submit.production.ios?.appleId).toBeUndefined();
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

  it("ships a production plist App Store Connect accepts", async () => {
    const config = await introspect("production");
    const plist = config.ios.infoPlist;

    expect(plist.NSBonjourServices).toBeUndefined();
    expect(plist.NSLocalNetworkUsageDescription).toBe(
      "Norish uses the local network to reach your Norish server when it runs on your network."
    );
    // ATS comes from Expo's template, not the repo; introspect only sees it with a local ios/.
    const template = path.join(path.dirname(require.resolve("expo/package.json")), "template.tgz");
    const templatePlist = execFileSync(
      "tar",
      ["-xzOf", template, "package/ios/HelloWorld/Info.plist"],
      { encoding: "utf8" }
    );

    expect(expo.ios.infoPlist.NSAppTransportSecurity).toBeUndefined();
    expect(templatePlist).toMatch(
      /<key>NSAllowsArbitraryLoads<\/key>\s*<false\/>\s*<key>NSAllowsLocalNetworking<\/key>\s*<true\/>/
    );
    expect(plist.NSFaceIDUsageDescription).toBeUndefined();
    expect(config.version).toBe(readJson(path.join(mobile, "../../package.json")).version);
    // iOS stays on the version Apple reviewed.
    expect(plist.CFBundleShortVersionString).toBe("0.28.0");
    expect(config.ios.privacyManifests).toMatchObject({
      NSPrivacyAccessedAPITypes: [
        {
          NSPrivacyAccessedAPIType: "NSPrivacyAccessedAPICategoryUserDefaults",
          NSPrivacyAccessedAPITypeReasons: ["1C8F.1"],
        },
      ],
      NSPrivacyCollectedDataTypes: [
        { NSPrivacyCollectedDataType: "NSPrivacyCollectedDataTypeOtherUserContent" },
        { NSPrivacyCollectedDataType: "NSPrivacyCollectedDataTypePhotosorVideos" },
      ],
    });
  }, 60_000);

  it("gives the widgets extension its own privacy manifest", async () => {
    const xcode = createRequire(fromCli.resolve("@expo/config-plugins/package.json"))("xcode");
    const template = path.join(path.dirname(require.resolve("expo/package.json")), "template.tgz");
    const pbxproj = "package/ios/HelloWorld.xcodeproj/project.pbxproj";
    const root = mkdtempSync(path.join(tmpdir(), "widgets-privacy-"));

    try {
      execFileSync("tar", ["-xzf", template, "-C", root, pbxproj]);
      mkdirSync(path.join(root, "ExpoWidgetsTarget"));

      // The target and group expo-widgets adds, on Expo's own template project.
      const project = xcode.project(path.join(root, pbxproj)).parseSync();
      const target = project.addTarget("ExpoWidgetsTarget", "app_extension");
      const group = project.addPbxGroup([], "ExpoWidgetsTarget", "ExpoWidgetsTarget");

      target.pbxNativeTarget.name = "ExpoWidgetsTarget";
      project.addToPbxGroup(group.uuid, project.getFirstProject().firstProject.mainGroup);

      const { mods } = require("../plugins/with-widgets-privacy")({
        name: "Norish",
        slug: "norish",
      });
      const run = () =>
        mods.ios.xcodeproj({ modRequest: { platformProjectRoot: root }, modResults: project });

      await run();
      await run();

      const resources = project.hash.project.objects.PBXResourcesBuildPhase;
      const phase = resources[project.buildPhase("Resources", target.uuid).replace("_comment", "")];
      const manifest = readFileSync(
        path.join(root, "ExpoWidgetsTarget/PrivacyInfo.xcprivacy"),
        "utf8"
      );

      expect(phase.files.map((file: { comment: string }) => file.comment)).toEqual([
        "PrivacyInfo.xcprivacy in Resources",
      ]);
      expect(group.pbxGroup.children.map((child: { comment: string }) => child.comment)).toEqual([
        "PrivacyInfo.xcprivacy",
      ]);
      expect(manifest).toContain("NSPrivacyAccessedAPICategoryUserDefaults");
      expect(manifest).toContain("1C8F.1");
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it("keeps the dev launcher's Bonjour service in a development build", async () => {
    const plist = (await introspect()).ios.infoPlist;

    expect(plist.NSBonjourServices).toEqual(["_expo._tcp"]);
    expect(plist.NSLocalNetworkUsageDescription).toMatch(/^Norish uses the local network/);
  }, 60_000);
});

describe("the Maestro flows' fake recogniser", () => {
  it("is refused under an EAS build profile", () => {
    const load = (env: Record<string, string>) =>
      execFileSync(process.execPath, ["-e", 'require("./metro.config.js")'], {
        cwd: mobile,
        env: { ...process.env, ...env },
        stdio: "pipe",
      });

    expect(() => load({ NORISH_FAKE_SPEECH: "1", EAS_BUILD_PROFILE: "production" })).toThrow(
      "never an EAS build"
    );
    expect(() => load({ NORISH_FAKE_SPEECH: "1", EAS_BUILD_PROFILE: "" })).not.toThrow();
  });
});
