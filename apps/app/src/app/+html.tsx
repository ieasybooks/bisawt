import { ScrollViewStyleReset, useServerDocumentContext } from "expo-router/html";
import type { ReactNode } from "react";
import { ICONS } from "../pages";
import { STATIC_SKY } from "../theme/sky";

// The document around every web page, rendered ahead of time (web only). The
// page fills the window, and dvh follows a phone browser's toolbars so the
// ring stays on screen. The Worker writes each page's language and direction
// into it (worker/serve.ts), and the app keeps them as the address changes.
const css = `
html, body { height: 100%; background: ${STATIC_SKY.h}; }
body { overflow: hidden; margin: 0; }
#root { display: flex; height: 100%; height: 100dvh; flex: 1; }
`;

export default function Root({ children }: { children: ReactNode }) {
  const { htmlAttributes, bodyAttributes, headNodes, bodyNodes } = useServerDocumentContext();
  return (
    <html {...htmlAttributes}>
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
        <ScrollViewStyleReset />
        <style dangerouslySetInnerHTML={{ __html: css }} />
        {ICONS.map((icon) => (
          <link key={icon.href} {...icon} />
        ))}
        {headNodes}
      </head>
      <body {...bodyAttributes}>
        {children}
        {bodyNodes}
      </body>
    </html>
  );
}
