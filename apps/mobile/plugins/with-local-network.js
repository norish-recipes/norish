const { withInfoPlist } = require("expo/config-plugins");

/** Norish's own local-network text, and no dev launcher Bonjour service in a production build. */
module.exports = (config, { localNetworkPermission }) =>
  withInfoPlist(config, (modConfig) => {
    const plist = modConfig.modResults;

    plist.NSLocalNetworkUsageDescription = localNetworkPermission;
    if (process.env.EAS_BUILD_PROFILE === "production") {
      const services = (plist.NSBonjourServices ?? []).filter(
        (service) => service !== "_expo._tcp"
      );

      if (services.length > 0) plist.NSBonjourServices = services;
      else delete plist.NSBonjourServices;
    }

    return modConfig;
  });
