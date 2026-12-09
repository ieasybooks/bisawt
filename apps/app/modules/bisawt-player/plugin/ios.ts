import { IOSConfig, withInfoPlist, withXcodeProject, type ConfigPlugin } from "expo/config-plugins";
import { createRequire } from "node:module";
import path from "node:path";

/** The native player's settings that the app's iOS project carries. */
const withPlayer: ConfigPlugin<{ audioBase: string }> = (config, { audioBase }) => withCatalog(withAudioBase(config, audioBase));

/** Where the audio and the catalog are served, which the player reads from Info.plist. */
const withAudioBase: ConfigPlugin<string> = (config, audioBase) =>
  withInfoPlist(config, (config) => {
    config.modResults.BisawtAudioBase = audioBase;
    // Only the dev server (bun run dev:audio) is plain HTTP, at a tailnet address that ATS takes no exception
    // for. iOS ignores NSAllowsArbitraryLoads beside NSAllowsLocalNetworking, which it covers anyway.
    if (audioBase.startsWith("http:")) config.modResults.NSAppTransportSecurity = { NSAllowsArbitraryLoads: true };
    return config;
  });

/**
 * The player reads the catalog the app ships, and the surahs' names, with no
 * JavaScript running (ios/Library.swift), so the app bundles packages/catalog's
 * own files. The project refers to them where they are, so a build always has
 * the current ones.
 */
const withCatalog: ConfigPlugin = (config) =>
  withXcodeProject(config, (config) => {
    const { projectRoot, platformProjectRoot } = config.modRequest;
    const project = config.modResults;
    const catalog = path.dirname(createRequire(path.join(projectRoot, "package.json")).resolve("@bisawt/catalog/catalog.json"));
    for (const file of [path.join(catalog, "catalog.json"), path.join(catalog, "src/surahs.json")]) {
      const filepath = path.relative(platformProjectRoot, file);
      IOSConfig.XcodeUtils.addResourceFileToGroup({ filepath, groupName: "", isBuildFile: true, project });
      // The xcode package doesn't know JSON, and writes its unknown fields as "undefined".
      for (const ref of Object.values(project.pbxFileReferenceSection()) as Record<string, unknown>[]) {
        if (ref.path !== `"${filepath}"`) continue;
        ref.lastKnownFileType = "text.json";
        for (const field of ["fileEncoding", "explicitFileType", "includeInIndex"]) delete ref[field];
      }
    }
    return config;
  });

export default withPlayer;
