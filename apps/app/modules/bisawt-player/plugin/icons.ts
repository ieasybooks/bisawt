import { IOSConfig, withDangerousMod, withXcodeProject, type ConfigPlugin } from "expo/config-plugins";
import { cpSync, readdirSync, rmSync } from "node:fs";
import path from "node:path";

/**
 * The app's icons, drawn by scripts/icons.ts into apps/app/assets/icon. On iOS, Sky's is the app's own icon
 * (ios.icon in app.json), and Light's and Dark's are the alternate icons a listener's theme switches the home
 * screen to (setIcon in the module, by the names ios/Icon.swift uses). Android keeps Sky's: it can switch an
 * icon only by turning off the launcher entry the app was opened through, which closes the app's task, a
 * share screen in it and a paused player's controls included.
 */
const ASSETS = "assets/icon";
const IOS_ALTERNATES = ["AppIconLight", "AppIconDark"];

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

/** Android's launcher icon, the night sky's adaptive icon, as resources drawn at each density in place of the template's. */
const withAndroidIcons: ConfigPlugin = (config) =>
  withDangerousMod(config, [
    "android",
    (config) => {
      const res = path.join(config.modRequest.platformProjectRoot, "app/src/main/res");
      for (const dir of readdirSync(res).filter((d) => d.startsWith("mipmap-")))
        for (const file of readdirSync(path.join(res, dir)).filter((f) => f.startsWith("ic_launcher"))) rmSync(path.join(res, dir, file));
      cpSync(path.join(config.modRequest.projectRoot, ASSETS, "android"), res, { recursive: true });
      return config;
    },
  ]);

const withIcons: ConfigPlugin = (config) => withAndroidIcons(withIosIcons(config));

export default withIcons;
