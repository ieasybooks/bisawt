// The bisawt-web Worker, which serves bisawt.ieasybooks.com from the web
// export that scripts/web-release.ts finished (apps/app/dist). Files come
// straight from Workers' static assets; every other address reaches here:
//
// - A page's address gets the page the export rendered for its kind, in its
//   language, with its own head written in (src/pages.ts). Every surah's page
//   renders the same, and an ayah's address is its surah's page, so one page
//   in each language serves every surah's and ayah's address.
// - A surah's address for a reciter the build doesn't list gets the surah's
//   page, kept out of search: the catalog in our storage can list reciters
//   before the site is deployed again, and the page waits for it.
// - The app page (/ar/app, /en/app), which sends a phone on to its store, is
//   a page only once a store lists the apps (src/stores/stores.ts), and /app,
//   the address to share for them, goes to it.
// - An unknown surah or ayah, or any other address, gets the not-found page
//   in its language, as a 404; the bare domain goes to the listen page. An
//   address that names no language is in the one the listener chose, which a
//   cookie keeps (src/lang.ts), or in Arabic.
//
// See docs/web-deployment.md.
import { dirOf, type Lang } from "../src/i18n";
import { headTags, pageAt, unlistedTags, type WebPage } from "../src/pages";
import { langOfCookie, langOfPath, paths } from "../src/paths";
import { DOCUMENT_START, missingPath, REVALIDATE, shellPath, SITE_FILE, type Shell, type Site } from "./site";

/** Workers' static assets, apps/app/dist. */
export type Assets = { fetch(request: Request | string): Promise<Response> };

const shellOf = (page: WebPage): Shell =>
  page.kind === "text" ? page.name : page.kind === "listen" || page.kind === "app" ? page.kind : "surah";

/** A page the export rendered, in its language and direction, with `head` written in. */
export function withHead(html: string, lang: Lang, head: string): string {
  if (!html.startsWith(DOCUMENT_START)) throw new Error("the page doesn't start as app/+html.tsx writes it");
  return `<!DOCTYPE html><html lang="${lang}" dir="${dirOf(lang)}"><head><meta charSet="utf-8"/>${head}${html.slice(DOCUMENT_START.length)}`;
}

/**
 * Where Cloudflare's visit statistics (Web Analytics) load their beacon from and send what it measures: the
 * ieasybooks.com zone has them on, and Cloudflare writes the beacon into each page as it serves it.
 */
const STATISTICS = { script: "https://static.cloudflareinsights.com", report: "https://cloudflareinsights.com" };

/**
 * A page's security headers. Scripts are the site's own, its pages' inline ones by their hashes, and the visit
 * statistics' beacon, which Cloudflare puts in each page and which reports to Cloudflare; Skia compiles
 * WebAssembly. React Native Web sets styles inline. The recitations and the refreshed catalog come from our
 * storage. No one frames the site.
 */
function securityHeaders(site: Site): Record<string, string> {
  const csp = [
    "default-src 'self'",
    `script-src 'self' 'wasm-unsafe-eval' ${STATISTICS.script} ${site.scripts.map((hash) => `'${hash}'`).join(" ")}`.trim(),
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self' data:",
    `connect-src 'self' ${site.audio} ${STATISTICS.report}`,
    `media-src 'self' ${site.audio}`,
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'none'",
    "frame-ancestors 'none'",
  ];
  return { "Content-Security-Policy": csp.join("; "), "X-Content-Type-Options": "nosniff" };
}

/** The Worker's answer to `request`, from the export's files in `assets`. */
export function serve(assets: Assets) {
  const files = new Map<string, Promise<string>>();
  // Kept for this copy of the Worker: a deploy brings new copies with the new files.
  const read = (url: URL, path: string): Promise<string> => {
    let file = files.get(path);
    if (!file) {
      file = assets.fetch(new URL(path, url).href).then((response) => {
        if (!response.ok) throw new Error(`${path}: HTTP ${response.status}`);
        return response.text();
      });
      // A read that failed is tried again by the next visit.
      file.catch(() => files.delete(path));
      files.set(path, file);
    }
    return file;
  };

  return async function respond(request: Request): Promise<Response> {
    const url = new URL(request.url);
    if (request.method !== "GET" && request.method !== "HEAD") {
      return new Response(null, { status: 405, headers: { Allow: "GET, HEAD" } });
    }
    const chosen = langOfCookie(request.headers.get("cookie"));
    if (url.pathname === "/") {
      return new Response(null, {
        status: 302,
        headers: { Location: paths.listen(chosen) + url.search, Vary: "Cookie", "Cache-Control": REVALIDATE },
      });
    }
    const known = JSON.parse(await read(url, SITE_FILE)) as Site;
    const offersApp = known.stores.length > 0;
    if (url.pathname === "/app" && offersApp) {
      return new Response(null, {
        status: 302,
        headers: { Location: paths.app(chosen) + url.search, Vary: "Cookie", "Cache-Control": REVALIDATE },
      });
    }
    const found = pageAt(url.pathname, known.reciters);
    const page = found && "kind" in found && found.kind === "app" && !offersApp ? null : found;
    if (page && "redirect" in page) {
      return new Response(null, { status: 308, headers: { Location: page.redirect + url.search, "Cache-Control": REVALIDATE } });
    }
    const named = langOfPath(url.pathname);
    const lang = named ?? chosen;
    const html = !page
      ? await read(url, missingPath(lang))
      : "unlisted" in page
        ? withHead(await read(url, shellPath(lang, "surah")), lang, unlistedTags(lang, page.unlisted.surah))
        : withHead(await read(url, shellPath(lang, shellOf(page))), lang, headTags(page));
    const headers = {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": REVALIDATE,
      ...securityHeaders(known),
      ...(named ? {} : { Vary: "Cookie" }),
    };
    return new Response(request.method === "HEAD" ? null : html, { status: page ? 200 : 404, headers });
  };
}
