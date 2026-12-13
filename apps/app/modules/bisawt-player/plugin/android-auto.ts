import { AndroidConfig, withAndroidManifest, type ConfigPlugin } from "expo/config-plugins";

/**
 * Android Auto lists an app as a media app by this entry in its manifest, which points at the module's own
 * description (android/src/main/res/xml/automotive_app_desc.xml); the module's media library then serves the car
 * (android/.../Library.kt). It is the entry Google Play reviews an app's car support by, so it comes with the app's
 * configuration rather than with the module's manifest.
 */
const withAndroidAuto: ConfigPlugin = (config) =>
  withAndroidManifest(config, (config) => {
    const application = AndroidConfig.Manifest.getMainApplicationOrThrow(config.modResults);
    AndroidConfig.Manifest.addMetaDataItemToMainApplication(
      application,
      "com.google.android.gms.car.application",
      "@xml/automotive_app_desc",
      "resource",
    );
    return config;
  });

export default withAndroidAuto;
