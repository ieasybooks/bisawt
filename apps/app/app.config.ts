import { buildNumber } from "@ieasybooks/release/build-number";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import type { ConfigContext, ExpoConfig } from "expo/config";
import withPlayer from "./modules/bisawt-player/plugin/index.ts";
import { version } from "./package.json";
import { AUDIO_BASE } from "./src/player/config.ts";

// The apps' version is apps/app/package.json's; the build numbers follow from
// it (1.2.3 builds as 1002003), as in Shawared. The native players get the
// screens' audio address through their plugin. The launch screen takes the
// middle of the duha sky, or of the isha sky when the phone is dark (SKIES in
// src/theme/sky.ts, whose zones the config can't load), and fades into the
// page's own sky. Its image is empty until Bisawt has its mark: the plugin
// sets the colour only along with an image. The web gets the MD5 of the
// catalog it ships, which is the ETag our storage gives the same catalog
// (scripts/upload-audio.ts), to skip downloading it again.
export default ({ config }: ConfigContext): ExpoConfig =>
  withPlayer(
    {
      ...config,
      name: config.name!,
      slug: config.slug!,
      version,
      extra: {
        ...config.extra,
        catalogMd5: createHash("md5")
          .update(readFileSync(require.resolve("@bisawt/catalog/catalog.json")))
          .digest("hex"),
      },
      ios: { ...config.ios, buildNumber: String(buildNumber(version)) },
      android: { ...config.android, versionCode: buildNumber(version) },
      plugins: [
        ...(config.plugins ?? []),
        ["expo-splash-screen", { image: "./assets/launch.png", backgroundColor: "#b5cde3", dark: { backgroundColor: "#0c1226" } }],
      ],
    },
    { audioBase: AUDIO_BASE },
  );
