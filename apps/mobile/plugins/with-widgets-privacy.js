const fs = require("node:fs");
const path = require("node:path");
const { IOSConfig, withXcodeProject } = require("expo/config-plugins");

const TARGET = "ExpoWidgetsTarget";
const FILE = "PrivacyInfo.xcprivacy";

// The widgets read the App Group's defaults, the one required-reason API the extension calls.
const MANIFEST = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>NSPrivacyAccessedAPITypes</key>
  <array>
    <dict>
      <key>NSPrivacyAccessedAPIType</key>
      <string>NSPrivacyAccessedAPICategoryUserDefaults</string>
      <key>NSPrivacyAccessedAPITypeReasons</key>
      <array>
        <string>1C8F.1</string>
      </array>
    </dict>
  </array>
  <key>NSPrivacyCollectedDataTypes</key>
  <array/>
  <key>NSPrivacyTracking</key>
  <false/>
</dict>
</plist>
`;

/** A privacy manifest for the widgets extension, which expo-widgets generates without one. */
module.exports = (config) =>
  withXcodeProject(config, (modConfig) => {
    const project = modConfig.modResults;
    const targetUuid = project.findTargetKey(TARGET);

    if (!targetUuid) throw new Error(`${TARGET} not found: list this plugin before expo-widgets.`);

    fs.writeFileSync(path.join(modConfig.modRequest.platformProjectRoot, TARGET, FILE), MANIFEST);
    if (!project.buildPhase("Resources", targetUuid)) {
      project.addBuildPhase([], "PBXResourcesBuildPhase", "Resources", targetUuid);
    }
    IOSConfig.XcodeUtils.addResourceFileToGroup({
      filepath: FILE,
      groupName: TARGET,
      project,
      isBuildFile: true,
      targetUuid,
    });

    return modConfig;
  });
