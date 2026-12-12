// What the app's Android project carries of its own, beside what the player
// module's plugin gives it (modules/bisawt-player/plugin): its launcher icon,
// a new text size taken in place, and the release builds' signing key.
// app.config.ts applies it.
import { AndroidConfig, withAndroidManifest, withAppBuildGradle, withDangerousMod, type ConfigPlugin } from "expo/config-plugins";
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

/**
 * Release builds sign with the upload key the ieasybooks apps share, as Shawared's do, when ANDROID_UPLOAD_KEYSTORE_FILE
 * names it: the release workflow gives them the vault's ANDROID_UPLOAD_KEYSTORE (a PKCS12 keystore, alias upload, its
 * password in ANDROID_UPLOAD_KEYSTORE_PASSWORD). Without it they keep Expo's debug signing, which no store takes. Google
 * Play signs the upload again with the app's own key; AppGallery takes the APK as this key signed it.
 */
const withReleaseSigning: ConfigPlugin = (config) =>
  withAppBuildGradle(config, (config) => {
    config.modResults.contents = addReleaseSigning(config.modResults.contents);
    return config;
  });

const RELEASE_SIGNING_CONFIG = `
        release {
            if (System.getenv("ANDROID_UPLOAD_KEYSTORE_FILE")) {
                storeFile file(System.getenv("ANDROID_UPLOAD_KEYSTORE_FILE"))
                storeType "pkcs12"
                storePassword System.getenv("ANDROID_UPLOAD_KEYSTORE_PASSWORD")
                keyAlias "upload"
                keyPassword System.getenv("ANDROID_UPLOAD_KEYSTORE_PASSWORD")
            }
        }`;

const RELEASE_SIGNING = 'signingConfig System.getenv("ANDROID_UPLOAD_KEYSTORE_FILE") ? signingConfigs.release : signingConfigs.debug';

/** Expo's android/app/build.gradle with the release signing config, which its release build type takes when the key is given. */
export function addReleaseSigning(gradle: string): string {
  if (gradle.includes("ANDROID_UPLOAD_KEYSTORE_FILE")) return gradle;
  const signingConfigs = gradle.match(/\n    signingConfigs \{\n/);
  // The release build type, up to its first signingConfig line.
  const releaseBuildType = gradle.match(/(\n    buildTypes \{[\s\S]*?\n        release \{[\s\S]*?)signingConfig signingConfigs\.debug/);
  if (!signingConfigs || !releaseBuildType)
    throw new Error("withReleaseSigning: android/app/build.gradle no longer has Expo's signingConfigs and release build type");
  const withConfig = gradle.replace(signingConfigs[0], `${signingConfigs[0].slice(0, -1)}${RELEASE_SIGNING_CONFIG}\n`);
  return withConfig.replace(releaseBuildType[0], `${releaseBuildType[1]}${RELEASE_SIGNING}`);
}

const withAndroid: ConfigPlugin = (config) => withIcons(withTextSize(withReleaseSigning(config)));

export default withAndroid;
