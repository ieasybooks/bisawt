import { buildNumber } from "@ieasybooks/release/build-number";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import type { ConfigContext, ExpoConfig } from "expo/config";
import withPlayer from "./modules/bisawt-player/plugin/index.ts";
import withAndroid from "./plugins/android.ts";
import withSiteLinks from "./plugins/links.ts";
import { version } from "./package.json";
import { SITE } from "./src/site.ts";
import { AUDIO_BASE } from "./src/player/config.ts";

// The apps' version is apps/app/package.json's; the build numbers follow from
// it (1.2.3 builds as 1002003), as in Shawared. The native players get the
// screens' audio address through their plugin, and Android's project its own
// parts through plugins/android.ts. The launch screen takes the middle of the
// duha sky, or of the isha sky when the phone is dark (SKIES in
// src/theme/sky.ts, whose zones the config can't load), with the word in the
// app icon's day or night ink, and fades into the page's own sky. The word is 120 pt wide, about
// as wide as the dial's lit surah, on a square it fills four fifths of
// (scripts/icons.ts). The web gets the MD5 of the
// catalog it ships, which is the ETag our storage gives the same catalog
// (scripts/upload-audio.ts), to skip downloading it again. The site's links
// open the apps through plugins/links.ts.
export default ({ config }: ConfigContext): ExpoConfig =>
  withSiteLinks(
    withAndroid(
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
            [
              "expo-splash-screen",
              {
                image: "./assets/launch.png",
                imageWidth: 150,
                backgroundColor: "#b5cde3",
                dark: { image: "./assets/launch-dark.png", backgroundColor: "#0c1226" },
              },
            ],
          ],
        },
        { audioBase: AUDIO_BASE },
      ),
    ),
    { site: SITE },
  );
