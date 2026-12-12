// The apps in the three stores, and how the site offers them on phones
// (app/+html.tsx): Safari's own banner on iPhones and iPads, the app bar above
// the page in other phones' browsers, and /app, the address to share for the
// apps, which sends a phone on to its store and shows a computer the stores'
// badges (AppPage.web.tsx). A store that doesn't list the app yet has no ID
// here, and nothing on the site points to it: with none, there is no banner,
// no bar and no /app. See docs/web-deployment.md.

export const STORE_NAMES = ["appStore", "googlePlay", "appGallery"] as const;
export type Store = (typeof STORE_NAMES)[number];

/**
 * Each store's ID for the apps, set once it lists them (docs/releasing.md), and null until then: App Store
 * Connect's Apple ID for the app (digits), Google Play's package name (app.json's android.package), and AppGallery
 * Connect's app ID (digits, apps/app/store/store.json's appGallery.appId).
 */
const IDS: Record<Store, string | null> = {
  appStore: null,
  googlePlay: null,
  appGallery: null,
};

/** IDs for the browser checks to run with (tests/app-banner.spec.ts): the dev server they run against is started with EXPO_PUBLIC_BISAWT_STAND_IN_STORES=1. */
const STAND_INS: Record<Store, string> = { appStore: "1234567890", googlePlay: "com.bisawt.app", appGallery: "123456789" };
export const STAND_IN = process.env.EXPO_PUBLIC_BISAWT_STAND_IN_STORES === "1";

const ADDRESSES: Record<Store, (id: string) => string> = {
  appStore: (id) => `https://apps.apple.com/app/id${id}`,
  googlePlay: (id) => `https://play.google.com/store/apps/details?id=${id}`,
  appGallery: (id) => `https://appgallery.huawei.com/app/C${id}`,
};

const ids = STAND_IN ? STAND_INS : IDS;

/** The app's page in each store that lists it. */
export const STORES: Partial<Record<Store, string>> = Object.fromEntries(
  STORE_NAMES.flatMap((store) => (ids[store] ? [[store, ADDRESSES[store](ids[store])]] : [])),
);
/** The stores that list the app, in the order the page shows them. */
export const LISTED: readonly Store[] = STORE_NAMES.filter((store) => STORES[store]);

/** The App Store's ID for the app, which Safari's banner takes (`apple-itunes-app`), once it lists it. */
export const APP_STORE_ID = ids.appStore;

/** What Android opens the app at a page by, when the app bar opens it: its scheme and package (app.json). */
export const SCHEME = "bisawt";
export const PACKAGE = "com.bisawt.app";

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

/** Sent when the listener leaves for the app from the app bar, so the page's player pauses. */
export const OPEN_APP_EVENT = "bisawt:open-app";

// Browsers on iPhones and iPads other than Safari, apps' among them: Safari shows Apple's banner, they don't.
const NOT_SAFARI =
  /CriOS|FxiOS|EdgiOS|OPiOS|OPT\/|YaBrowser|DuckDuckGo|GSA\/|FBAN|FBAV|FB_IAB|Instagram|Line\/|Snapchat|musical_ly|Bytedance|TikTok|Twitter|LinkedInApp|Pinterest|WhatsApp|Telegram/i;
// Apps' browsers on Android, which may not hand an intent:// link on to the system.
const ANDROID_IN_APP = /; wv\)|FBAN|FBAV|FB_IAB|Instagram|Line\/|Snapchat|musical_ly|Bytedance|TikTok/i;

/**
 * Where the app bar's Open takes a phone's browser at `path` (with its query), or null for no bar. Each way
 * ends in the app or its store page, which offers Open when the app is there. Only a store that lists the app
 * gets a bar.
 *
 * - Safari on iPhones and iPads: no bar. Apple's banner opens the app at the page, or offers it.
 * - Other browsers on iPhones and iPads: the App Store page.
 * - Android browsers: the app at the same page, through its bisawt:// address, which every version of the app
 *   has; Google Play when the app isn't there.
 * - Apps' browsers on Android: the Google Play page.
 * - Huawei phones: the AppGallery page.
 * - Computers, and HarmonyOS NEXT, which runs no Android apps: no bar.
 */
export const APP_LINK_OF_DEVICE = `function (ua, touchPoints, path) {
  var stores = ${JSON.stringify(STORES)};
  var store = (${STORE_OF_DEVICE})(ua, touchPoints);
  if (!store || !stores[store]) return null;
  if (store === "appStore") return /Safari\\//.test(ua) && !${NOT_SAFARI}.test(ua) ? null : stores.appStore;
  if (store === "appGallery" || ${ANDROID_IN_APP}.test(ua)) return stores[store];
  return "intent://" + path.replace(/^\\//, "") + "#Intent;scheme=${SCHEME};package=${PACKAGE};S.browser_fallback_url=" + encodeURIComponent(stores.googlePlay) + ";end";
}`;

/** Safari's banner opens the app at the page the listener is on, with its query. */
export const smartBannerArgument = (site: string) => `(function () {
  var meta = document.querySelector('meta[name="apple-itunes-app"]');
  if (meta) meta.setAttribute("content", "app-id=${APP_STORE_ID}, app-argument=" + ${JSON.stringify(site)} + location.pathname + location.search);
})();`;

export type BarTexts = { text: string; open: string; close: string };

/**
 * Shows the app bar (`#app-banner`, drawn by app/+html.tsx above the app) on a phone's browser that gets one,
 * before the page is painted: it runs where the bar is in the markup, ahead of the app, and `data-app-banner`
 * on the page makes room for it. Not in an installed web app. Open goes to the page the listener is at when
 * they tap, and pauses the player (OPEN_APP_EVENT); × hides the bar for the visit. Its words follow the page's
 * language.
 */
export const appBanner = (texts: Record<"ar" | "en", BarTexts>) => `(function () {
  var d = document.documentElement;
  var bar = document.getElementById("app-banner");
  var linkOf = ${APP_LINK_OF_DEVICE};
  var link = function () { return linkOf(navigator.userAgent, navigator.maxTouchPoints || 0, location.pathname + location.search); };
  var installed = (window.matchMedia && matchMedia("(display-mode: standalone)").matches) || navigator.standalone === true;
  if (!bar || installed || !link()) return;
  var open = bar.querySelector("a");
  var close = bar.querySelector("button");
  // Set here, not in the markup, so pages without the bar don't load it.
  bar.querySelector("img").src = "/apple-touch-icon.png";
  var texts = ${JSON.stringify(texts)};
  var words = function () {
    var t = texts[d.lang === "en" ? "en" : "ar"];
    bar.setAttribute("aria-label", t.text);
    bar.querySelector("p").textContent = t.text;
    open.textContent = t.open;
    close.setAttribute("aria-label", t.close);
  };
  words();
  new MutationObserver(words).observe(d, { attributes: true, attributeFilter: ["lang"] });
  open.href = link();
  open.addEventListener("click", function () {
    open.href = link();
    window.dispatchEvent(new Event(${JSON.stringify(OPEN_APP_EVENT)}));
  });
  close.addEventListener("click", function () { d.removeAttribute("data-app-banner"); });
  d.setAttribute("data-app-banner", "");
})();`;
