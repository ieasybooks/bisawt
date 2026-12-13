import {
  IOSConfig,
  withAppDelegate,
  withDangerousMod,
  withEntitlementsPlist,
  withInfoPlist,
  withXcodeProject,
  type ConfigPlugin,
} from "expo/config-plugins";
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

/**
 * What the iOS project carries for Siri, whose requests to play reach the player with no JavaScript running
 * (ios/Siri.swift): the app says it takes them, and React Native starts only for the phone's screen.
 */
const withSiriRequests: ConfigPlugin = (config) => withLateReactNative(withSiri(config));

/**
 * Siri hands its requests to play to the app itself, with no extension: the app says it takes them, in its
 * English name too, as its own is Arabic, and its delegate gives them to the player's handler. iOS 27 also asks the
 * app's own App Intent, which the app's target builds.
 */
const withSiri: ConfigPlugin = (config) => {
  config = withEntitlementsPlist(config, (config) => {
    config.modResults["com.apple.developer.siri"] = true;
    return config;
  });
  config = withInfoPlist(config, (config) => {
    config.modResults.INIntentsSupported = ["INPlayMediaIntent"];
    config.modResults.INSupportedMediaCategories = ["INMediaCategoryGeneral"];
    config.modResults.INAlternativeAppNames = [{ INAlternativeAppName: "Bisawt" }];
    return config;
  });
  config = withXcodeProject(config, (config) => {
    // iOS 27's App Intent, which Xcode reads from the app's own target (ios/App/PlayAudio.swift).
    const { platformProjectRoot, projectName } = config.modRequest;
    const filepath = path.relative(platformProjectRoot, path.join(import.meta.dirname, "../ios/App/PlayAudio.swift"));
    if (!config.modResults.hasFile(filepath))
      IOSConfig.XcodeUtils.addBuildSourceFileToGroup({ filepath, groupName: projectName!, project: config.modResults });
    return config;
  });
  return withAppDelegate(config, (config) => {
    const lines = config.modResults.contents.split("\n");
    if (lines.some((l) => l.includes("handlerFor intent: INIntent"))) return config;
    const end = lines.findIndex((l) => l.startsWith("class ReactNativeDelegate"));
    const close = lines.slice(0, end).findLastIndex((l) => l === "}");
    const imports = lines.findIndex((l) => l.startsWith("import "));
    if (end < 0 || close < 0 || imports < 0) throw new Error("withSiri: AppDelegate.swift isn't the file it expects");
    lines.splice(
      close,
      0,
      "",
      "  // Siri's requests to play, which the player takes with no JavaScript running (withSiri in bisawt-player's plugin).",
      "  @objc func application(_ application: UIApplication, handlerFor intent: INIntent) -> Any? {",
      "    Siri.handler(for: intent)",
      "  }",
    );
    // Expo's generated module list imports the module as internal, which every import of it in the target must match.
    lines.splice(imports, 0, "internal import BisawtPlayer", "import Intents");
    config.modResults.contents = lines.join("\n");
    return config;
  });
};

/**
 * iOS connects the phone's scene in the background to run the app's intents with the app closed, as for Siri or
 * Shortcuts, and Expo's scene delegate starts React Native as the scene connects, though nothing shows and the player
 * needs no JavaScript. It starts once the scene comes to the front instead, which follows the connection at once when
 * the app opens on the screen, so Siri and the car play as soon as the player alone is ready. A scene connects
 * "unattached" either way, so the connection can't tell the two apart.
 */
const withLateReactNative: ConfigPlugin = (config) =>
  withDangerousMod(config, [
    "ios",
    (config) => {
      const file = path.join(config.modRequest.platformProjectRoot, config.modRequest.projectName!, "SceneDelegate.swift");
      const text = readFileSync(file, "utf8");
      if (text.includes(LATE[0]!)) return config;
      const at = "  // Extension point for config plugins.\n";
      if (!text.includes(at)) throw new Error("withLateReactNative: SceneDelegate.swift isn't the file it expects");
      writeFileSync(file, text.replace(at, at + "\n" + LATE.join("\n") + "\n"));
      return config;
    },
  ]);

const LATE = [
  "  // React Native starts once the scene comes to the front (withLateReactNative in bisawt-player's plugin).",
  "  private var connection: (session: UISceneSession, options: UIScene.ConnectionOptions)?",
  "",
  "  override func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options connectionOptions: UIScene.ConnectionOptions) {",
  "    connection = (session, connectionOptions)",
  "  }",
  "",
  "  override func sceneWillEnterForeground(_ scene: UIScene) {",
  "    if let connection {",
  "      self.connection = nil",
  "      super.scene(scene, willConnectTo: connection.session, options: connection.options)",
  "    }",
  "    super.sceneWillEnterForeground(scene)",
  "  }",
];

export default withSiriRequests;
