// Expo's Metro config. The web export (package.json's export:web) sets
// BISAWT_WEB_EXPORT, which gives the export's assets plain addresses
// (plugins/plain-asset-paths.js); the apps' native builds keep Expo's paths.
const { getDefaultConfig } = require("expo/metro-config");

const config = getDefaultConfig(__dirname);
if (process.env.BISAWT_WEB_EXPORT === "1") {
  config.transformer.assetPlugins = [...(config.transformer.assetPlugins ?? []), require.resolve("./plugins/plain-asset-paths.js")];
}

module.exports = config;
