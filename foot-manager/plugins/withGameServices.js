// Game Center and Google Play Games (modules/game-services). Applied at
// prebuild (dev client / EAS builds), so a change here needs a new build.
//  • iOS: the Game Center entitlement. EAS switches the capability on for the
//    app id by itself; the achievements are made in App Store Connect.
//  • Android: the project id from the Play Console. Left blank, Google Play
//    Games stays off and nothing is added.
const { AndroidConfig, withAndroidManifest, withEntitlementsPlist, withStringsXml } = require("@expo/config-plugins");

const NAME = "game_services_project_id";

module.exports = function withGameServices(config, { googleProjectId = "" } = {}) {
  config = withEntitlementsPlist(config, (cfg) => {
    cfg.modResults["com.apple.developer.game-center"] = true;
    return cfg;
  });
  const id = String(googleProjectId || "").trim();
  if (!id) return config;
  if (!/^\d{6,20}$/.test(id)) throw new Error(`withGameServices: googleProjectId must be the number from the Play Console, not "${id}"`);
  config = withStringsXml(config, (cfg) => {
    cfg.modResults = AndroidConfig.Strings.setStringItem([{ $: { name: NAME, translatable: "false" }, _: id }], cfg.modResults);
    return cfg;
  });
  return withAndroidManifest(config, (cfg) => {
    const app = AndroidConfig.Manifest.getMainApplicationOrThrow(cfg.modResults);
    AndroidConfig.Manifest.addMetaDataItemToMainApplication(app, "com.google.android.gms.games.APP_ID", `@string/${NAME}`);
    return cfg;
  });
};
