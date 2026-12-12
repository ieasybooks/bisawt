// The site's links open the apps at the same page (docs/web-deployment.md#app-links): iOS's associated domain
// and Android's verified filter, for the site's host (SITE in src/paths.ts) and the paths Apple's file under
// public/.well-known claims. Expo Router routes the link by its path, as it does a bisawt:// one. app.config.ts
// applies it.
import type { ConfigPlugin } from "expo/config-plugins";
import { readFileSync } from "node:fs";
import path from "node:path";

export const APPLE_FILE = path.join(import.meta.dirname, "../public/.well-known/apple-app-site-association");

/** The paths Apple's file claims for the app, as Apple writes them: `*` is any run of characters. */
export function claimedPaths(): string[] {
  const file = JSON.parse(readFileSync(APPLE_FILE, "utf8")) as {
    applinks: { details: { components: { "/": string; exclude?: boolean }[] }[] };
  };
  return file.applinks.details[0]!.components.filter((c) => !c.exclude).map((c) => c["/"]);
}

/** A claimed path as Android's filter takes it: as it is, or as a pattern, whose `.*` is any run of characters. */
export const androidPath = (claimed: string) =>
  claimed.includes("*") ? { pathPattern: claimed.replaceAll("*", ".*") } : { path: claimed };

const withSiteLinks: ConfigPlugin<{ site: string }> = (config, { site }) => {
  const host = new URL(site).host;
  return {
    ...config,
    ios: { ...config.ios, associatedDomains: [...(config.ios?.associatedDomains ?? []), `applinks:${host}`] },
    android: {
      ...config.android,
      intentFilters: [
        ...(config.android?.intentFilters ?? []),
        {
          action: "VIEW",
          // Android checks the site's assetlinks.json and, when it names the app's key, opens these links in the app.
          autoVerify: true,
          data: [{ scheme: "https", host }, ...claimedPaths().map(androidPath)],
          category: ["BROWSABLE", "DEFAULT"],
        },
      ],
    },
  };
};

export default withSiteLinks;
