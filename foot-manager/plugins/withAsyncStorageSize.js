// Raises AsyncStorage's Android database cap (6 MB by default).
// Career saves (plus Ultimate Team data) can reach ~5 MB compressed, and a
// write past the cap fails, silently losing progress. Applied at prebuild
// (dev client / EAS builds); Expo Go ships its own fixed native build.
const { withGradleProperties } = require("@expo/config-plugins");

const KEY = "AsyncStorage_db_size_in_MB";

module.exports = function withAsyncStorageSize(config, { sizeMB = 64 } = {}) {
  return withGradleProperties(config, (cfg) => {
    cfg.modResults = cfg.modResults.filter((p) => !(p.type === "property" && p.key === KEY));
    cfg.modResults.push({ type: "property", key: KEY, value: String(sizeMB) });
    return cfg;
  });
};
