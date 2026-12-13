// The site's links open the apps at the same page (docs/web-deployment.md#app-links): Apple's and Android's
// files under /.well-known (apps/app/public) name the apps and the paths they take, and plugins/links.ts gives
// the apps SITE's host, as iOS's associated domain and Android's verified filter for the same paths. A new
// route fails here until Apple's file claims it or it's listed as staying on the web.
import { readdirSync, readFileSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { describe, expect, it } from "vitest";
import withSiteLinks, { claimedPaths } from "../apps/app/plugins/links.ts";
import { LANGS } from "../apps/app/src/i18n";
import { SITE } from "../apps/app/src/site";

const app = join(import.meta.dirname, "../apps/app");
const read = (path: string) => readFileSync(join(app, path), "utf8");
const expo = JSON.parse(read("app.json")).expo;
const apple = JSON.parse(read("public/.well-known/apple-app-site-association"));
const assetlinks = JSON.parse(read("public/.well-known/assetlinks.json"));

/** The upload key the ieasybooks apps share, which signs the APK AppGallery serves (Shawared's assetlinks.json names it too). */
const UPLOAD_KEY = "9D:E6:FD:8C:3C:3D:93:57:A5:F4:32:DA:EF:B2:49:2C:E8:46:64:45:BB:B3:77:3F:8A:BA:98:0B:8E:11:7B:4A";
/** Google Play's app signing key for Bisawt, which signs the copy Play installs (Play Console, Protected by Google Play ›
 *  App signing). */
const PLAY_KEY = "B5:C0:6B:2A:34:E8:34:7A:DA:74:74:49:A8:21:16:C8:25:EE:19:65:1B:2D:49:57:75:03:B7:B2:F4:17:EC:9C";

// The pages that stay on the web: the four the stores link, and the app page, which leads to the stores.
const WEB_ONLY = LANGS.flatMap((lang) => ["about", "privacy", "support", "terms", "app"].map((page) => `/${lang}/${page}`));

/** The app's routes as Apple's patterns, in each language: groups and index drop out, and any other [param] is "*". */
function routes(): string[] {
  const dir = join(app, "src/app");
  const found = readdirSync(dir, { recursive: true, encoding: "utf8" })
    .filter((file) => file.endsWith(".tsx") && !/(^|[/\\])[_+]/.test(file))
    .map((file) =>
      relative(dir, join(dir, file.replace(/\.tsx$/, "")))
        .split(sep)
        .filter((part) => !/^\(.*\)$/.test(part) && part !== "index"),
    );
  return found
    .flatMap((parts) => (parts[0] === "[lang]" ? LANGS.map((lang) => [lang, ...parts.slice(1)]) : [parts]))
    .map((parts) => `/${parts.map((part) => (/^\[.+\]$/.test(part) ? "*" : part)).join("/")}`)
    .sort();
}

const escaped = (text: string) => text.replace(/[.*?+^$()[\]{}|\\/-]/g, "\\$&");

/** Whether a path Apple's file claims takes `address`: its `*` is any run of characters, slashes too. */
const appleTakes = (claimed: string, address: string) => new RegExp(`^${claimed.split("*").map(escaped).join(".*")}$`).test(address);

/** Whether a path of Android's filter takes `address`: a pattern's `.` is any character and `*` repeats the one before. */
const androidTakes = ({ path, pathPattern }: { path?: string; pathPattern?: string }, address: string) =>
  path !== undefined ? path === address : new RegExp(`^${pathPattern!.replace(/[?+^$()[\]{}|\\/-]/g, "\\$&")}$`).test(address);

const applePaths = claimedPaths();
const linked = withSiteLinks({ ...expo, name: expo.name, slug: expo.slug }, { site: SITE });
const filter = linked.android!.intentFilters!.at(-1)!;
const host = new URL(SITE).host;

const IN_APPS = ["/", "/ar", "/en", "/ar/alafasy/al-kahf", "/en/muaiqly/al-baqarah/255"];
const ON_WEB = [...WEB_ONLY, "/app", "/sitemap.xml", "/surahs/018.png"];

describe("the app links", () => {
  it("claim every page the apps have, and only those", () => {
    expect([...applePaths].sort()).toEqual(routes().filter((route) => !WEB_ONLY.includes(route)));
    for (const page of WEB_ONLY) expect(routes(), page).toContain(page);
  });

  it("take a surah's and an ayah's addresses, and leave the web's own pages and the address to share for the apps alone", () => {
    const opens = (address: string) => applePaths.some((claimed) => appleTakes(claimed, address));
    for (const address of IN_APPS) expect(opens(address), address).toBe(true);
    for (const address of ON_WEB) expect(opens(address), address).toBe(false);
  });

  it("give Android the same addresses, on the site's host", () => {
    expect(filter).toMatchObject({ action: "VIEW", autoVerify: true, category: ["BROWSABLE", "DEFAULT"] });
    const [where, ...paths] = filter.data as { scheme?: string; host?: string; path?: string; pathPattern?: string }[];
    expect(where).toEqual({ scheme: "https", host });
    // An address each claimed path takes, as well as the pages that open in the apps and those that stay on the web.
    const addresses = [...applePaths.map((claimed) => claimed.replaceAll("*", "x")), ...IN_APPS, ...ON_WEB];
    for (const address of addresses)
      expect(
        paths.some((d) => androidTakes(d, address)),
        address,
      ).toBe(applePaths.some((claimed) => appleTakes(claimed, address)));
  });

  it("name the iOS app, and give it the site's host", () => {
    expect(apple.applinks.details).toHaveLength(1);
    expect(apple.applinks.details[0].appIDs).toEqual([`${expo.ios.appleTeamId}.${expo.ios.bundleIdentifier}`]);
    expect(linked.ios!.associatedDomains).toEqual([`applinks:${host}`]);
  });

  it("verify Android's filter against the keys the stores' copies are signed with", () => {
    const [link] = assetlinks;
    expect(assetlinks).toHaveLength(1);
    expect(link.relation).toEqual(["delegate_permission/common.handle_all_urls"]);
    expect(link.target).toMatchObject({ namespace: "android_app", package_name: expo.android.package });
    // The upload key, and Google Play's app signing key (docs/web-deployment.md#app-links), each on its own: without
    // either, links wouldn't open the copy that store serves.
    const prints: string[] = link.target.sha256_cert_fingerprints;
    expect(prints, "AppGallery's copy").toContain(UPLOAD_KEY);
    expect(prints, "Google Play's copy").toContain(PLAY_KEY);
    expect(prints).toHaveLength(2);
  });
});
