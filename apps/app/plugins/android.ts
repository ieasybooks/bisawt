// What the app's Android project carries of its own, beside what the player
// module's plugin gives it (modules/bisawt-player/plugin): its launcher icon,
// and a new text size taken in place. app.config.ts applies it.
import { AndroidConfig, withAndroidManifest, withDangerousMod, type ConfigPlugin } from "expo/config-plugins";
import { cpSync, readdirSync, rmSync } from "node:fs";
import path from "node:path";

/**
 * Android's launcher icon, the night sky's adaptive icon that scripts/icons.ts draws into
 * apps/app/assets/icon/android, as resources at each density in place of the template's. (iOS's is
 * app.json's ios.icon, whose day and night looks the phone switches with its appearance.) Neither follows the
 * app's theme: iOS tells the listener each time an app changes its icon, and Android changes one only by
 * turning off the launcher entry the app was opened through, which closes the app's task.
 */
const withIcons: ConfigPlugin = (config) =>
  withDangerousMod(config, [
    "android",
    (config) => {
      const res = path.join(config.modRequest.platformProjectRoot, "app/src/main/res");
      for (const dir of readdirSync(res).filter((d) => d.startsWith("mipmap-")))
        for (const file of readdirSync(path.join(res, dir)).filter((f) => f.startsWith("ic_launcher"))) rmSync(path.join(res, dir, file));
      cpSync(path.join(config.modRequest.projectRoot, "assets/icon/android"), res, { recursive: true });
      return config;
    },
  ]);

/**
 * A new text size in Android's settings reaches the app in place, as on iOS: React Native takes it up as
 * the app comes back, and the ayat page fades to the new size at the ayah it was on. Left to Android, the
 * activity was made again: a blank screen for two seconds, then the listen page in place of the ayat.
 */
const withTextSize: ConfigPlugin = (config) =>
  withAndroidManifest(config, (config) => {
    const activity = AndroidConfig.Manifest.getMainActivityOrThrow(config.modResults);
    const changes = (activity.$["android:configChanges"] ?? "").split("|").filter(Boolean);
    if (!changes.includes("fontScale")) activity.$["android:configChanges"] = [...changes, "fontScale"].join("|");
    return config;
  });

const withAndroid: ConfigPlugin = (config) => withIcons(withTextSize(config));

export default withAndroid;
