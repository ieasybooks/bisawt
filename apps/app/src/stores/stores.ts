// The apps in the three stores, and how the site offers them on phones
// (app/+html.tsx): Safari's own banner on iPhones and iPads, the app bar above
// the page in other phones' browsers (AppBar.tsx), and /app, the address to
// share for the apps, which sends a phone on to its store and shows a computer
// the stores' badges (AppPage.web.tsx). A store has its ID here once the app
// is sent to it, and its link works once the store publishes the app; a store
// without one isn't offered, and with none there is no banner, no bar and no
// /app. See docs/web-deployment.md.
import app from "../../app.json";
import { SITE } from "../site";

const STORE_NAMES = ["appStore", "googlePlay", "appGallery"] as const;
export type Store = (typeof STORE_NAMES)[number];

/**
 * Each store's ID for the apps, set once they're sent to it (docs/web-deployment.md), and null until then: App Store
 * Connect's Apple ID for the app (digits), Google Play's package name (app.json's android.package), and AppGallery
 * Connect's app ID (store/store.json's appGallery.appId, which the release needs from the start). stores.test.ts
 * holds the last two to them.
 */
const IDS: Record<Store, string | null> = {
  appStore: "6846524156",
  googlePlay: "com.bisawt.app",
  appGallery: "120252571",
};

const ADDRESSES: Record<Store, (id: string) => string> = {
  appStore: (id) => `https://apps.apple.com/app/id${id}`,
  googlePlay: (id) => `https://play.google.com/store/apps/details?id=${id}`,
  appGallery: (id) => `https://appgallery.huawei.com/app/C${id}`,
};

/**
 * IDs for the browser checks to run with (tests/stores.spec.ts): the dev server they run against is started with
 * EXPO_PUBLIC_BISAWT_STAND_IN_STORES=1, which the release refuses (scripts/web-release.ts).
 */
const STAND_INS: Record<Store, string> = { appStore: "1234567890", googlePlay: app.expo.android.package, appGallery: "123456789" };
export const STAND_IN = process.env.EXPO_PUBLIC_BISAWT_STAND_IN_STORES === "1";

const ids = STAND_IN ? STAND_INS : IDS;

/** The app's page in each store that lists it. */
export const STORES: Partial<Record<Store, string>> = Object.fromEntries(
  STORE_NAMES.flatMap((store) => (ids[store] ? [[store, ADDRESSES[store](ids[store])]] : [])),
);
/** The stores that list the app, in the order the page shows them. */
export const LISTED: readonly Store[] = STORE_NAMES.filter((store) => STORES[store]);

/** The App Store's ID for the app, which Safari's banner takes (`apple-itunes-app`), once it lists it. */
export const APP_STORE_ID = ids.appStore;

/**
 * Which store a browser's device takes its apps from, or null to show the page, from its user agent and its
 * touch points. As source, because it runs in the page's head before the app's scripts: old JavaScript, on its
 * own. As Shawared's:
 *
 * - iPhones and iPads go to the App Store. An iPad's Safari asks for the desktop site as a Mac does, but a Mac
 *   has no touch screen.
 * - Huawei's phones go to AppGallery: those sold since 2019 have no Google Play. Their browser names itself
 *   (HuaweiBrowser, HMSCore), and apps' web views carry the build (Build/HUAWEI…). Chrome hides the phone's
 *   maker, so a Huawei phone running Chrome goes to Google Play: most of those are older phones, which have it.
 * - Other Android phones and tablets go to Google Play.
 * - HarmonyOS NEXT (OpenHarmony) runs no Android apps, so it gets the page, though its browser says Android too.
 */
export const STORE_OF_DEVICE = `function (ua, touchPoints) {
  if (/OpenHarmony/i.test(ua)) return null;
  if (/iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && touchPoints > 1)) return "appStore";
  if (!/Android/.test(ua)) return null;
  return /huawei|hmscore/i.test(ua) ? "appGallery" : "googlePlay";
}`;

/**
 * Sends a phone on to its store, if that lists the app, as /app starts to load: in place of the page, so back
 * leads where the listener came from. The page carries on loading meanwhile, so a browser that stays on it has
 * the badges.
 */
export const storeRedirect = `(function () {
  var stores = ${JSON.stringify(STORES)};
  var store = (${STORE_OF_DEVICE})(navigator.userAgent, navigator.maxTouchPoints || 0);
  if (store && stores[store]) location.replace(stores[store]);
})();`;

/** Safari's banner opens the app at the page the listener is on, with its query. */
export const smartBannerArgument = `(function () {
  var meta = document.querySelector('meta[name="apple-itunes-app"]');
  if (meta) meta.setAttribute("content", "app-id=${APP_STORE_ID}, app-argument=" + ${JSON.stringify(SITE)} + location.pathname + location.search);
})();`;
