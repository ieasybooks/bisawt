import { buildNumber } from "@ieasybooks/release/build-number";
import type { ConfigContext, ExpoConfig } from "expo/config";
import withPlayer from "./modules/bisawt-player/plugin/index.ts";
import { version } from "./package.json";
import { AUDIO_BASE } from "./src/player/config.ts";

// The apps' version is apps/app/package.json's; the build numbers follow from
// it (1.2.3 builds as 1002003), as in Shawared. The native players get the
// screens' audio address through their plugin.
export default ({ config }: ConfigContext): ExpoConfig =>
  withPlayer(
    {
      ...config,
      name: config.name!,
      slug: config.slug!,
      version,
      ios: { ...config.ios, buildNumber: String(buildNumber(version)) },
      android: { ...config.android, versionCode: buildNumber(version) },
    },
    { audioBase: AUDIO_BASE },
  );
