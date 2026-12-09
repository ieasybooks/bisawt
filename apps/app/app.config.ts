import { buildNumber } from "@ieasybooks/release/build-number";
import type { ConfigContext, ExpoConfig } from "expo/config";
import withPlayerIos from "./modules/bisawt-player/plugin/ios.ts";
import { version } from "./package.json";
import { AUDIO_BASE } from "./src/player/config.ts";

// The apps' version is apps/app/package.json's; the build numbers follow from
// it (1.2.3 builds as 1002003), as in Shawared. The native players take the
// audio address from the build.
export default ({ config }: ConfigContext): ExpoConfig => ({
  ...config,
  name: config.name!,
  slug: config.slug!,
  version,
  ios: { ...config.ios, buildNumber: String(buildNumber(version)) },
  plugins: [...(config.plugins ?? []), [withPlayerIos, { audioBase: AUDIO_BASE }]],
  android: { ...config.android, versionCode: buildNumber(version) },
});
