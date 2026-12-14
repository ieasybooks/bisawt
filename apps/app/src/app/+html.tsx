import { ScrollViewStyleReset, useServerDocumentContext } from "expo-router/html";
import type { ReactNode } from "react";
import { LANGS } from "../i18n";
import { ICONS } from "../pages";
import { paths } from "../paths";
import { AppBar, appBarCss } from "../stores/AppBar";
import { APP_STORE_ID, LISTED, smartBannerArgument, storeRedirect } from "../stores/stores";
import { STATIC_SKY } from "../theme/sky";
import { WIDE } from "../ui/viewport";

// The document around every web page, rendered ahead of time (web only). The
// page fills the window, and dvh follows a phone browser's toolbars so the
// ring stays on screen. Phones' browsers paint their own bar in the sky at
// the page's top (theme-color), which app/_layout.tsx keeps as the sky
// changes. The Worker writes each page's language and direction
// into it (worker/serve.ts), and the app keeps them as the address changes.
//
// Once a store lists the apps (stores/stores.ts), phones' browsers are offered
// them: Safari's own banner on iPhones and iPads, which opens the app at the
// page, and the app bar above the page in other phones' browsers
// (stores/AppBar.tsx), drawn before the app's scripts run. The app page sends a
// phone on to its store instead.
const css = `
html, body { height: 100%; background: ${STATIC_SKY.h}; }
body { overflow: hidden; margin: 0; }
#root { display: flex; height: 100%; height: 100dvh; flex: 1; }
@media (max-width: ${WIDE - 1}px) { [data-wide-only] { display: none !important; } }
`;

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
        <meta name="theme-color" content={STATIC_SKY.t} />
        {/* The app page sends a phone on to its store before the app's scripts run. */}
        {offered && appPage && <script dangerouslySetInnerHTML={{ __html: storeRedirect }} />}
        {APP_STORE_ID && !appPage && (
          <>
            <meta name="apple-itunes-app" content={`app-id=${APP_STORE_ID}`} />
            <script dangerouslySetInnerHTML={{ __html: smartBannerArgument }} />
          </>
        )}
        <ScrollViewStyleReset />
        <style dangerouslySetInnerHTML={{ __html: bar ? css + appBarCss : css }} />
        {ICONS.map((icon) => (
          <link key={icon.href} {...icon} />
        ))}
        {headNodes}
      </head>
      <body {...bodyAttributes}>
        {bar && <AppBar />}
        {children}
        {bodyNodes}
      </body>
    </html>
  );
}
