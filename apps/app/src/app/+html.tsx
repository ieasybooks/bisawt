import { ScrollViewStyleReset, useServerDocumentContext } from "expo-router/html";
import type { ReactNode } from "react";
import { LANGS, t } from "../i18n";
import { ICONS } from "../pages";
import { paths } from "../paths";
import { SITE } from "../site";
import { APP_STORE_ID, appBanner, LISTED, smartBannerArgument, storeRedirect, type BarTexts } from "../stores/stores";
import { rgb, STATIC_SKY } from "../theme/sky";
import { WIDE } from "../ui/viewport";

// The document around every web page, rendered ahead of time (web only). The
// page fills the window, and dvh follows a phone browser's toolbars so the
// ring stays on screen. The Worker writes each page's language and direction
// into it (worker/serve.ts), and the app keeps them as the address changes.
//
// Once a store lists the apps (stores/stores.ts), phones' browsers are offered
// them: Safari's own banner on iPhones and iPads, which opens the app at the
// page, and the app bar above the page in other phones' browsers, drawn before
// the app's scripts run. The app page sends a phone on to its store instead.
const BAR_HEIGHT = 60;

const css = `
html, body { height: 100%; background: ${STATIC_SKY.h}; }
body { overflow: hidden; margin: 0; }
#root { display: flex; height: 100%; height: 100dvh; flex: 1; }
@media (max-width: ${WIDE - 1}px) { [data-wide-only] { display: none !important; } }
`;

// The bar takes the page's sky at its top, and its ink, which the app sets as the sky changes (app/_layout.tsx);
// until it runs, the sky the page is rendered with. Open is filled as the app's chips are (ui/Chip.tsx): an ink
// outline there marks the one chosen.
const barCss = `
#app-banner { display: none; }
html[data-app-banner] #app-banner {
  display: flex; position: fixed; z-index: 10; top: 0; left: 0; right: 0; height: ${BAR_HEIGHT}px; box-sizing: border-box;
  align-items: center; gap: 10px; padding: 0 16px 0 10px;
  background: var(--sky-top, ${STATIC_SKY.t}); color: var(--ink, ${STATIC_SKY.ink});
  border-bottom: 1px solid var(--sep, rgba(${rgb(STATIC_SKY.ink).join(", ")}, 0.11));
  font: 14px/1.5 NotoKufiArabic_400Regular, system-ui, sans-serif;
}
html[dir="rtl"][data-app-banner] #app-banner { padding: 0 10px 0 16px; }
html[lang="en"] #app-banner { font-family: Inter_400Regular, system-ui, sans-serif; font-size: 13px; }
html[data-app-banner] #root { margin-top: ${BAR_HEIGHT}px; height: calc(100% - ${BAR_HEIGHT}px); height: calc(100dvh - ${BAR_HEIGHT}px); }
#app-banner button {
  flex: none; display: grid; place-items: center; width: 32px; height: 32px; margin: 0; padding: 0;
  border: 0; border-radius: 50%; background: none; color: inherit; cursor: pointer;
}
#app-banner img { flex: none; width: 40px; height: 40px; border-radius: 9px; }
#app-banner p { flex: 1; min-width: 0; margin: 0; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
#app-banner a {
  flex: none; display: flex; align-items: center; height: 34px; padding: 0 16px; box-sizing: border-box;
  background: var(--fill, rgba(${rgb(STATIC_SKY.ink).join(", ")}, 0.08)); border-radius: 17px; color: inherit; text-decoration: none;
  font-family: NotoKufiArabic_500Medium, system-ui, sans-serif;
}
html[lang="en"] #app-banner a { font-family: Inter_500Medium, system-ui, sans-serif; }
`;

const barTexts = Object.fromEntries(
  LANGS.map((lang) => [lang, { text: t(lang, "appBar"), open: t(lang, "openApp"), close: t(lang, "close") }]),
) as Record<"ar" | "en", BarTexts>;

export default function Root({ children, pathname }: { children: ReactNode; pathname: string }) {
  const { htmlAttributes, bodyAttributes, headNodes, bodyNodes } = useServerDocumentContext();
  const offered = LISTED.length > 0;
  const appPage = LANGS.some((lang) => pathname === paths.app(lang));
  const bar = offered && !appPage;
  return (
    <html {...htmlAttributes}>
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
        {/* The app page sends a phone on to its store before the app's scripts run. */}
        {offered && appPage && <script dangerouslySetInnerHTML={{ __html: storeRedirect }} />}
        {APP_STORE_ID && !appPage && (
          <>
            <meta name="apple-itunes-app" content={`app-id=${APP_STORE_ID}`} />
            <script dangerouslySetInnerHTML={{ __html: smartBannerArgument(SITE) }} />
          </>
        )}
        <ScrollViewStyleReset />
        <style dangerouslySetInnerHTML={{ __html: bar ? css + barCss : css }} />
        {ICONS.map((icon) => (
          <link key={icon.href} {...icon} />
        ))}
        {headNodes}
      </head>
      <body {...bodyAttributes}>
        {bar && (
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
            <script dangerouslySetInnerHTML={{ __html: appBanner(barTexts) }} />
          </>
        )}
        {children}
        {bodyNodes}
      </body>
    </html>
  );
}
