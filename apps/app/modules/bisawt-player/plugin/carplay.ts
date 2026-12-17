import { withEntitlementsPlist, withInfoPlist, type ConfigPlugin } from "expo/config-plugins";

/**
 * What the iOS project carries for CarPlay, which plays with no JavaScript running: CarPlay's scene
 * (ios/CarPlay.swift) and its entitlement.
 */
const withCarPlay: ConfigPlugin = (config) => withCarPlayEntitlement(withCarPlayScene(config));

/** CarPlay opens the app in a scene of its own, beside the phone's, which Expo's SceneDelegate starts React Native in. */
const withCarPlayScene: ConfigPlugin = (config) =>
  withInfoPlist(config, (config) => {
    const manifest = (config.modResults.UIApplicationSceneManifest ??= {}) as { UISceneConfigurations?: Record<string, unknown> };
    manifest.UISceneConfigurations = {
      ...manifest.UISceneConfigurations,
      CPTemplateApplicationSceneSessionRoleApplication: [
        {
          UISceneClassName: "CPTemplateApplicationScene",
          UISceneConfigurationName: "CarPlay",
          UISceneDelegateClassName: "BisawtCarPlayScene",
        },
      ],
    };
    return config;
  });

/**
 * CarPlay's audio entitlement, which Apple grants on request, and granted Bisawt's App ID on 17 December 2026
 * (docs/releasing.md).
 */
const withCarPlayEntitlement: ConfigPlugin = (config) =>
  withEntitlementsPlist(config, (config) => {
    config.modResults["com.apple.developer.carplay-audio"] = true;
    return config;
  });

export default withCarPlay;
