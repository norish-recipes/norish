// The app version is the release's, from the root package.json; iOS takes only its numeric part.
// @boundaries-ignore the release version lives in the root package.json
const { version } = require("../../package.json");

module.exports = ({ config }) => ({
  ...config,
  version,
  ios: { ...config.ios, version: version.split("-")[0] },
});
