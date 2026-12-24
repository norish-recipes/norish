const path = require("node:path");
const { getDefaultConfig } = require("expo/metro-config");
const { withUniwindConfig } = require("uniwind/metro");
const { wrapWithReanimatedMetroConfig } = require("react-native-reanimated/metro-config");

const fakeSpeech = process.env.NORISH_FAKE_SPEECH === "1";

if (fakeSpeech && process.env.EAS_BUILD_PROFILE)
  throw new Error("NORISH_FAKE_SPEECH is for the Maestro flows' build, never an EAS build");

const config = getDefaultConfig(__dirname);

config.resolver.unstable_enablePackageExports = true;

// SVG transformer: allow importing .svg files as React components
const { transformer, resolver } = config;
config.transformer = {
  ...transformer,
  babelTransformerPath: require.resolve("react-native-svg-transformer"),
};
config.resolver = {
  ...resolver,
  assetExts: (resolver.assetExts ?? []).filter((ext) => ext !== "svg"),
  sourceExts: [...(resolver.sourceExts ?? []), "svg"],
  // The Maestro flows' build: a simulator hears no speech, so the flows say it.
  ...(fakeSpeech && {
    resolveRequest: (context, name, platform) =>
      name === "expo-speech-recognition"
        ? { type: "sourceFile", filePath: path.join(__dirname, "maestro/fake-speech.ts") }
        : context.resolveRequest(context, name, platform),
  }),
};

module.exports = withUniwindConfig(wrapWithReanimatedMetroConfig(config), {
  cssEntryFile: "./src/global.css",
  dtsFile: "./src/uniwind-env.d.ts",
});
