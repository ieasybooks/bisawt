import {
  AndroidConfig,
  IOSConfig,
  withAndroidManifest,
  withInfoPlist,
  withMainActivity,
  withXcodeProject,
  type ConfigPlugin,
} from "expo/config-plugins";
import { createRequire } from "node:module";
import path from "node:path";
import withAndroidAuto from "./android-auto.ts";
import withCarPlay from "./carplay.ts";
import withSiriRequests from "./siri.ts";

/**
 * What the app's iOS and Android projects carry for the player, which runs with no JavaScript (the lock screen,
 * the car, Siri), and for the module's other work: the page, or the link, Android's activity opens.
 */
const withPlayer: ConfigPlugin<{ audioBase: string }> = (config, { audioBase }) =>
  withSiriRequests(
    withCarPlay(withAndroidAuto(withLateLink(withPageBack(withCatalog(withBackgroundAudio(withAudioBase(config, audioBase))))))),
  );

/**
 * Where the audio and the catalog are served. Both players read it from their app's own manifest under this
 * name: iOS from Info.plist, Android from the manifest's meta-data.
 */
const AUDIO_BASE = "BisawtAudioBase";

const withAudioBase: ConfigPlugin<string> = (config, audioBase) => {
  config = withInfoPlist(config, (config) => {
    config.modResults[AUDIO_BASE] = audioBase;
    // Only the dev server (bun run dev:audio) is plain HTTP, at a tailnet address that ATS takes no exception
    // for, and Android release builds refuse it too unless the app allows it. iOS ignores
    // NSAllowsArbitraryLoads beside NSAllowsLocalNetworking, which it covers anyway.
    if (audioBase.startsWith("http:")) config.modResults.NSAppTransportSecurity = { NSAllowsArbitraryLoads: true };
    return config;
  });
  return withAndroidManifest(config, (config) => {
    const application = AndroidConfig.Manifest.getMainApplicationOrThrow(config.modResults);
    AndroidConfig.Manifest.addMetaDataItemToMainApplication(application, AUDIO_BASE, audioBase);
    if (audioBase.startsWith("http:")) application.$["android:usesCleartextTraffic"] = "true";
    return config;
  });
};

/** iOS plays on with the screen locked only in this mode. Android's module asks for the same in its own manifest. */
const withBackgroundAudio: ConfigPlugin = (config) =>
  withInfoPlist(config, (config) => {
    const modes: string[] = config.modResults.UIBackgroundModes ?? [];
    if (!modes.includes("audio")) config.modResults.UIBackgroundModes = [...modes, "audio"];
    return config;
  });

/**
 * The player reads the catalog the app ships, the surahs' names, the spellings
 * a spoken request's names are found by and its own words, with no JavaScript
 * running (ios/Library.swift, ios/Language.swift), so the app bundles
 * packages/catalog's own files, packages/quran's spellings and the module's
 * words.json; and the lock screen and the car show the surahs' pictures
 * (ios/NowPlaying.swift), which the app keeps as the module's folder of them.
 * The project refers to them where they are, so a build always has
 * the current ones. Android's module bundles them itself (android/build.gradle).
 */
const withCatalog: ConfigPlugin = (config) =>
  withXcodeProject(config, (config) => {
    const { projectRoot, platformProjectRoot } = config.modRequest;
    const project = config.modResults;
    const modules = createRequire(path.join(projectRoot, "package.json"));
    const catalog = path.dirname(modules.resolve("@bisawt/catalog/catalog.json"));
    // @bisawt/quran's entry, src/index.ts, is beside the spellings.
    const quran = path.dirname(modules.resolve("@bisawt/quran"));
    const files = [
      [path.join(catalog, "catalog.json"), "text.json"],
      [path.join(catalog, "src/surahs.json"), "text.json"],
      [path.join(quran, "surah-spellings.json"), "text.json"],
      [path.join(quran, "reciter-spellings.json"), "text.json"],
      [path.join(import.meta.dirname, "../words.json"), "text.json"],
      // A folder reference, which the app keeps whole as artwork/.
      [path.join(import.meta.dirname, "../artwork"), "folder"],
    ];
    for (const [file, type] of files) {
      const filepath = path.relative(platformProjectRoot, file!);
      IOSConfig.XcodeUtils.addResourceFileToGroup({ filepath, groupName: "", isBuildFile: true, project });
      // The xcode package knows neither JSON nor folders, and writes its unknown fields as "undefined".
      for (const ref of Object.values(project.pbxFileReferenceSection()) as Record<string, unknown>[]) {
        if (ref.path !== `"${filepath}"`) continue;
        ref.lastKnownFileType = type;
        for (const field of ["fileEncoding", "explicitFileType", "includeInIndex"]) delete ref[field];
      }
    }
    return config;
  });

/**
 * Android makes the activity again from the state it saved after a change such as another language, or after
 * it closed the app in the background, when the listener comes back to it: with the intent that first started
 * the app, whose link the screens would follow again, back to its surah and reciter, while the page that was
 * open was lost. An activity made again is handed that state and a new one isn't, so only a new one keeps its
 * link, and one made again opens the page that was open (android/.../Page.kt), as the link that started it.
 */
const withPageBack: ConfigPlugin = (config) =>
  withMainActivity(config, (config) => {
    const scheme = [config.scheme ?? []].flat()[0];
    if (!scheme) throw new Error("withPageBack: the app has no scheme to open a page by");
    const line = `com.bisawt.player.Page.created(this, savedInstanceState != null, "${scheme}")`;
    const lines = config.modResults.contents.split("\n");
    if (lines.some((l) => l.trim() === line)) return config;
    const at = lines.findIndex((l) => l.trim().startsWith("super.onCreate("));
    if (at < 0) throw new Error("withPageBack: MainActivity has no super.onCreate to come before");
    const indent = lines[at]!.match(/^\s*/)![0];
    lines.splice(
      at,
      0,
      `${indent}// The page that was open, not the link that started the app (withPageBack in bisawt-player's plugin).`,
      `${indent}${line}`,
    );
    config.modResults.contents = lines.join("\n");
    return config;
  });

/**
 * A link that comes while Android has the app closed in the background reaches an activity it makes again
 * from the last one, before the screens are up to take it, and was lost. MainActivity keeps it as its
 * intent, which the screens read once they are. A launch with no link, as from the home screen, keeps the
 * intent it has, which may bring back the page that was open (withPageBack).
 */
const withLateLink: ConfigPlugin = (config) =>
  withMainActivity(config, (config) => {
    const lines = config.modResults.contents.split("\n");
    if (lines.some((l) => l.includes("override fun onNewIntent("))) return config;
    const end = lines.findLastIndex((l) => l === "}");
    const at = lines.findIndex((l) => l.startsWith("import "));
    if (end < 0 || at < 0) throw new Error("withLateLink: MainActivity isn't the class it expects");
    lines.splice(
      end,
      0,
      "",
      "  override fun onNewIntent(intent: Intent) {",
      "    super.onNewIntent(intent)",
      "    if (intent.data != null) setIntent(intent)",
      "  }",
    );
    lines.splice(at, 0, "import android.content.Intent");
    config.modResults.contents = lines.join("\n");
    return config;
  });

export default withPlayer;
