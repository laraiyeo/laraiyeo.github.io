// Metro configuration for the Football Manager Expo app.
//
// expo-sqlite ships a WebAssembly build for web targets. Metro does not treat
// `.wasm` as an asset by default, which made `expo export --platform web` fail
// with "None of these files exist: wa-sqlite.wasm". Registering the extension
// as an asset lets the web bundle resolve it.
const { getDefaultConfig } = require("expo/metro-config");

const config = getDefaultConfig(__dirname);

config.resolver.assetExts = [...config.resolver.assetExts, "wasm"];

module.exports = config;
