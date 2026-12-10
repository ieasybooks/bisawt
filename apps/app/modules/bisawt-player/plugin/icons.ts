import { AndroidConfig, IOSConfig, withAndroidManifest, withDangerousMod, withXcodeProject, type ConfigPlugin } from "expo/config-plugins";
import { cpSync, readdirSync, rmSync } from "node:fs";
import path from "node:path";

/**
 * The icons a listener's theme switches the home screen to (setIcon in the module), drawn by
 * scripts/icons.ts into apps/app/assets/icon. Sky's is the app's own icon (ios.icon in app.json on iOS);
 * Light's and Dark's are iOS's alternate icons and Android's activity-aliases, by the names ios/Icon.swift
 * and android/…/Icon.kt use.
 */
const ASSETS = "assets/icon";
const IOS_ALTERNATES = ["AppIconLight", "AppIconDark"];
/** Each alias and its icon; the first is on until the module turns another on. */
const ANDROID_ALIASES = { SkyIcon: "ic_launcher", LightIcon: "ic_launcher_light", DarkIcon: "ic_launcher_dark" };

/**
 * iOS's alternate icons are Icon Composer documents beside the app's own, which the asset catalog compiler
 * builds for every iOS the app runs on and names in Info.plist.
 */
const withIosIcons: ConfigPlugin = (config) => {
  config = withDangerousMod(config, [
    "ios",
    (config) => {
      const { projectRoot, platformProjectRoot, projectName } = config.modRequest;
      for (const name of IOS_ALTERNATES) {
        const target = path.join(platformProjectRoot, projectName!, `${name}.icon`);
        rmSync(target, { recursive: true, force: true });
        cpSync(path.join(projectRoot, ASSETS, "ios", `${name}.icon`), target, { recursive: true });
      }
      return config;
    },
  ]);
  return withXcodeProject(config, (config) => {
    const project = config.modResults;
    const projectName = config.modRequest.projectName!;
    for (const name of IOS_ALTERNATES) {
      const filepath = `${projectName}/${name}.icon`;
      if (!project.hasFile(filepath))
        IOSConfig.XcodeUtils.addResourceFileToGroup({ filepath, groupName: projectName, project, isBuildFile: true });
    }
    const [, target] = IOSConfig.Target.findNativeTargetByName(project, projectName);
    for (const [, { buildSettings }] of IOSConfig.XcodeUtils.getBuildConfigurationsForListId(project, target.buildConfigurationList))
      buildSettings.ASSETCATALOG_COMPILER_ALTERNATE_APPICON_NAMES = `"${IOS_ALTERNATES.join(" ")}"`;
    return config;
  });
};

/**
 * Android's launcher shows the app through one activity-alias per icon, each opening MainActivity, which
 * keeps the links and gives its place in the launcher to them. The icons are resources drawn at each
 * density, in place of the template's.
 */
const withAndroidIcons: ConfigPlugin = (config) => {
  config = withDangerousMod(config, [
    "android",
    (config) => {
      const res = path.join(config.modRequest.platformProjectRoot, "app/src/main/res");
      for (const dir of readdirSync(res).filter((d) => d.startsWith("mipmap-")))
        for (const file of readdirSync(path.join(res, dir)).filter((f) => f.startsWith("ic_launcher"))) rmSync(path.join(res, dir, file));
      cpSync(path.join(config.modRequest.projectRoot, ASSETS, "android"), res, { recursive: true });
      return config;
    },
  ]);
  return withAndroidManifest(config, (config) => {
    launchThroughAliases(config.modResults);
    return config;
  });
};

/** Moves MainActivity's place in the launcher to an activity-alias per icon (ANDROID_ALIASES). */
export function launchThroughAliases(manifest: AndroidConfig.Manifest.AndroidManifest) {
  const application = AndroidConfig.Manifest.getMainApplicationOrThrow(manifest);
  const main = AndroidConfig.Manifest.getMainActivityOrThrow(manifest);
  const launcher = ({ action, category }: AndroidConfig.Manifest.ManifestIntentFilter) =>
    !!action?.some((a) => a.$["android:name"] === "android.intent.action.MAIN") &&
    !!category?.some((c) => c.$["android:name"] === "android.intent.category.LAUNCHER");
  main["intent-filter"] = main["intent-filter"]?.filter((filter) => !launcher(filter));
  const aliases = Object.entries(ANDROID_ALIASES).map(([name, icon], i) => ({
    $: {
      "android:name": `.${name}`,
      "android:targetActivity": main.$["android:name"],
      "android:icon": `@mipmap/${icon}`,
      "android:roundIcon": `@mipmap/${icon}_round`,
      "android:enabled": i === 0 ? "true" : "false",
      "android:exported": "true",
    } as const,
    "intent-filter": [
      {
        action: [{ $: { "android:name": "android.intent.action.MAIN" } }],
        category: [{ $: { "android:name": "android.intent.category.LAUNCHER" } }],
      },
    ],
  }));
  const ours = new Set<string>(aliases.map((a) => a.$["android:name"]));
  application["activity-alias"] = [
    ...(application["activity-alias"] ?? []).filter((a) => !ours.has(a.$?.["android:name"] ?? "")),
    ...aliases,
  ];
  return manifest;
}

const withIcons: ConfigPlugin = (config) => withAndroidIcons(withIosIcons(config));

export default withIcons;
