// The app version is the release's, from the root package.json.
// @boundaries-ignore the release version lives in the root package.json
const { version } = require("../../package.json");

module.exports = ({ config }) => ({
  ...config,
  version,
  // iOS stays on the version Apple reviewed: a new one sends TestFlight builds back to review.
  ios: { ...config.ios, version: "0.28.0" },
});
