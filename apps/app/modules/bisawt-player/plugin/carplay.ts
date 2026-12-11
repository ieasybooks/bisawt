import { IOSConfig, withEntitlementsPlist, withFinalizedMod, withInfoPlist, type ConfigPlugin } from "expo/config-plugins";
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

/**
 * What the iOS project carries for CarPlay, which plays with no JavaScript running: CarPlay's scene
 * (ios/CarPlay.swift) and its entitlement.
 */
const withCarPlay: ConfigPlugin = (config) => withCarPlayEntitlement(withCarPlayScene(config));

/**
 * Apple grants the CarPlay audio entitlement on request, and a device build that asks for it before then can't be
 * signed. Until then only the Simulator's builds carry it, which CarPlay's window there needs; set this once Apple
 * has granted it, and every build carries it.
 */
const CARPLAY_GRANTED = false;
const CARPLAY = "com.apple.developer.carplay-audio";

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
 * Once granted, the app's entitlements carry CarPlay's key. Before, the Simulator's builds sign with a copy of them
 * that adds it, made once every other plugin has written them and the project names their file.
 */
const withCarPlayEntitlement: ConfigPlugin = (config) => {
  if (CARPLAY_GRANTED)
    return withEntitlementsPlist(config, (config) => {
      config.modResults[CARPLAY] = true;
      return config;
    });
  return withFinalizedMod(config, [
    "ios",
    (config) => {
      const project = IOSConfig.XcodeUtils.getPbxproj(config.modRequest.projectRoot);
      const [, target] = IOSConfig.Target.findFirstNativeTarget(project);
      for (const [, { buildSettings }] of IOSConfig.XcodeUtils.getBuildConfigurationsForListId(project, target.buildConfigurationList)) {
        const entitlements = String(buildSettings.CODE_SIGN_ENTITLEMENTS ?? "").replace(/^"|"$/g, "");
        if (!entitlements) throw new Error("withCarPlayEntitlement: the app target has no entitlements file");
        const simulator = entitlements.replace(/\.entitlements$/, "-simulator.entitlements");
        // The plist as Expo writes it: an empty dict as <dict/>, the key last in one that isn't.
        const key = `<key>${CARPLAY}</key>\n<true/>`;
        const text = readFileSync(path.join(config.modRequest.platformProjectRoot, entitlements), "utf8");
        const copy = text.includes("<dict/>")
          ? text.replace("<dict/>", `<dict>\n${key}\n</dict>`)
          : text.replace(/<\/dict>\s*<\/plist>\s*$/, `${key}\n</dict>\n</plist>\n`);
        if (!copy.includes(key)) throw new Error("withCarPlayEntitlement: the app's entitlements aren't the plist it expects");
        writeFileSync(path.join(config.modRequest.platformProjectRoot, simulator), copy);
        buildSettings['"CODE_SIGN_ENTITLEMENTS[sdk=iphonesimulator*]"'] = simulator;
      }
      writeFileSync(project.filepath, project.writeSync());
      return config;
    },
  ]);
};

export default withCarPlay;
