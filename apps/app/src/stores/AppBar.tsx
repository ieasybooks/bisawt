// The app bar: above the page in phones' browsers other than Safari, a line
// offering the app, Open and × (docs/web-deployment.md#the-apps-on-phones).
// It is drawn before the app's scripts run: app/+html.tsx puts its style and
// markup in every page but the app page once a store lists the apps
// (stores.ts), and its script shows it on a phone that gets one. Once the app
// runs, AppBarSync keeps it in the page's colours and pauses the player when
// Open leaves for the app.
import app from "../../app.json";
import { LANGS, t } from "../i18n";
import { paletteOf, type Palette } from "../theme";
import { STATIC_SKY } from "../theme/sky";
import { uiFont } from "../ui/fonts";
import { STORE_OF_DEVICE, STORES } from "./stores";

const HEIGHT = 60;

/** Sent when the listener leaves for the app from the bar, so the page's player pauses (AppBarSync). */
export const OPEN_APP_EVENT = "bisawt:open-app";

/** The bar's colours from the page's palette: its sky at the top, its ink, the hairline under it, and Open's fill. */
export const barColours = (palette: Palette) => ({
  "--sky-top": palette.t,
  "--ink": palette.ink,
  "--sep": palette.sep,
  "--fill": palette.fill,
});

const colours = (palette: Palette) =>
  Object.entries(barColours(palette))
    .map(([name, value]) => `${name}: ${value};`)
    .join(" ");

// In the colours of the sky the page is rendered with, until the app hands it its own. Open is filled as the
// app's chips are (ui/Chip.tsx): an ink outline there marks the one chosen.
export const appBarCss = `
:root { ${colours(paletteOf("sky", STATIC_SKY))} }
#app-banner { display: none; }
html[data-app-banner] #app-banner {
  display: flex; position: fixed; z-index: 10; top: 0; left: 0; right: 0; height: ${HEIGHT}px; box-sizing: border-box;
  align-items: center; gap: 10px; padding: 0 16px 0 10px;
  background: var(--sky-top); color: var(--ink); border-bottom: 1px solid var(--sep);
  font: 14px/1.5 ${uiFont("ar")}, system-ui, sans-serif;
}
html[dir="rtl"][data-app-banner] #app-banner { padding: 0 10px 0 16px; }
html[lang="en"] #app-banner { font-family: ${uiFont("en")}, system-ui, sans-serif; font-size: 13px; }
html[data-app-banner] #root { margin-top: ${HEIGHT}px; height: calc(100% - ${HEIGHT}px); height: calc(100dvh - ${HEIGHT}px); }
#app-banner button {
  flex: none; display: grid; place-items: center; width: 32px; height: 32px; margin: 0; padding: 0;
  border: 0; border-radius: 50%; background: none; color: inherit; cursor: pointer;
}
#app-banner img { flex: none; width: 40px; height: 40px; border-radius: 9px; }
#app-banner p { flex: 1; min-width: 0; margin: 0; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
#app-banner a {
  flex: none; display: flex; align-items: center; height: 34px; padding: 0 16px; box-sizing: border-box;
  background: var(--fill); border-radius: 17px; color: inherit; text-decoration: none;
  font-family: ${uiFont("ar", "medium")}, system-ui, sans-serif;
}
html[lang="en"] #app-banner a { font-family: ${uiFont("en", "medium")}, system-ui, sans-serif; }
`;

// Browsers on iPhones and iPads other than Safari, apps' among them: Safari shows Apple's banner, they don't.
const NOT_SAFARI =
  /CriOS|FxiOS|EdgiOS|OPiOS|OPT\/|YaBrowser|DuckDuckGo|GSA\/|FBAN|FBAV|FB_IAB|Instagram|Line\/|Snapchat|musical_ly|Bytedance|TikTok|Twitter|LinkedInApp|Pinterest|WhatsApp|Telegram/i;
// Apps' browsers on Android, which may not hand an intent:// link on to the system.
const ANDROID_IN_APP = /; wv\)|FBAN|FBAV|FB_IAB|Instagram|Line\/|Snapchat|musical_ly|Bytedance|TikTok/i;

/**
 * Where Open takes a phone's browser at `path` (with its query), or null for no bar. Each way ends in the app or
 * its store page, which offers Open when the app is there. Only a store that lists the app gets a bar.
 *
 * - Safari on iPhones and iPads: no bar. Apple's banner opens the app at the page, or offers it.
 * - Other browsers on iPhones and iPads: the App Store page.
 * - Android browsers: the app at the same page, through its bisawt:// address, which every version of the app
 *   has; Google Play when the app isn't there.
 * - Apps' browsers on Android: the Google Play page.
 * - Huawei phones: the AppGallery page.
 * - Computers, and HarmonyOS NEXT, which runs no Android apps: no bar.
 */
const LINK_OF_DEVICE = `function (ua, touchPoints, path) {
  var stores = ${JSON.stringify(STORES)};
  var store = (${STORE_OF_DEVICE})(ua, touchPoints);
  if (!store || !stores[store]) return null;
  if (store === "appStore") return /Safari\\//.test(ua) && !${NOT_SAFARI}.test(ua) ? null : stores.appStore;
  if (store === "appGallery" || ${ANDROID_IN_APP}.test(ua)) return stores[store];
  return "intent://" + path.replace(/^\\//, "") + "#Intent;scheme=${app.expo.scheme};package=${app.expo.android.package};S.browser_fallback_url=" + encodeURIComponent(stores.googlePlay) + ";end";
}`;

const TEXTS = Object.fromEntries(
  LANGS.map((lang) => [lang, { text: t(lang, "appBar"), open: t(lang, "openApp"), close: t(lang, "close") }]),
);

/**
 * Shows the bar on a phone's browser that gets one, before the page is painted: it runs where the bar is in the
 * markup, ahead of the app, and `data-app-banner` on the page makes room for it. Not in an installed web app.
 * Open goes to the page the listener is at when they tap, and pauses the player (OPEN_APP_EVENT); × hides the
 * bar for the visit. Its words follow the page's language.
 */
const SCRIPT = `(function () {
  var d = document.documentElement;
  var bar = document.getElementById("app-banner");
  var linkOf = ${LINK_OF_DEVICE};
  var link = function () { return linkOf(navigator.userAgent, navigator.maxTouchPoints || 0, location.pathname + location.search); };
  var installed = (window.matchMedia && matchMedia("(display-mode: standalone)").matches) || navigator.standalone === true;
  if (!bar || installed || !link()) return;
  var open = bar.querySelector("a");
  var close = bar.querySelector("button");
  // Set here, not in the markup, so pages without the bar don't load it.
  bar.querySelector("img").src = "/apple-touch-icon.png";
  var texts = ${JSON.stringify(TEXTS)};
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

/** The bar's markup and script, first in the page's body, ahead of the app. */
export function AppBar() {
  return (
    <>
      <aside id="app-banner">
        <button type="button">
          <svg
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            aria-hidden="true"
          >
            <path d="M18 6 6 18M6 6l12 12" />
          </svg>
        </button>
        <img alt="" width={40} height={40} />
        <p />
        <a />
      </aside>
      <script dangerouslySetInnerHTML={{ __html: SCRIPT }} />
    </>
  );
}
