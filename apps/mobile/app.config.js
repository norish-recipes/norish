// The app version is the release's, from the root package.json; iOS takes only its numeric part.
const { version } = require("../../package.json");

module.exports = ({ config }) => ({
  ...config,
  version,
  ios: { ...config.ios, version: version.split("-")[0] },
});
