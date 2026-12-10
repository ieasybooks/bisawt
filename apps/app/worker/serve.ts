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
// - An unknown surah or ayah, or any other address, gets the not-found page
//   in its language, as a 404; the bare domain goes to the listen page in the
//   browser's language, as the app does.
//
// See docs/web-deployment.md.
import type { ReciterInfo } from "@bisawt/catalog";
import type { PageName } from "../src/about/texts";
import type { Lang } from "../src/i18n";
import { headTags, pageAt, unlistedSurahAt, unlistedTags, type WebPage } from "../src/pages";
import { langOfPath, paths } from "../src/paths";

/** Workers' static assets, apps/app/dist. */
export type Assets = { fetch(request: Request | string): Promise<Response> };

/** What scripts/web-release.ts tells the Worker about the build, in _worker/site.json. */
export type Site = {
  /** The catalog's reciters, as the build ships them. */
  reciters: ReciterInfo[];
  /** The inline scripts of the pages, as Content-Security-Policy hashes ('sha256-…'). */
  scripts: string[];
  /** Where the app plays recitations and refreshes its catalog from. */
  audio: string;
};

/** The pages the export renders that the Worker serves, in each language: the listen page, a surah's, and each text page. */
export type Shell = "listen" | "surah" | PageName;
const shellOf = (page: WebPage): Shell => (page.kind === "listen" ? "listen" : page.kind === "text" ? page.name : "surah");

/** Where the build keeps them for the Worker, with the not-found pages and what it says of itself: under _worker/, which no address serves as it is. */
export const shellPath = (lang: Lang, shell: Shell) => `/_worker/${lang}/${shell}.html`;
export const missingPath = (lang: Lang) => `/_worker/${lang}/404.html`;
export const SITE_FILE = "/_worker/site.json";

/** How every page the export renders starts (app/+html.tsx); its head goes right after, ahead of its styles. */
export const DOCUMENT_START = '<!DOCTYPE html><html><head><meta charSet="utf-8"/>';

/** A page the export rendered, in its language and direction, with `head` written in. */
export function withHead(html: string, lang: Lang, head: string): string {
  if (!html.startsWith(DOCUMENT_START)) throw new Error("the page doesn't start as app/+html.tsx writes it");
  const dir = lang === "ar" ? "rtl" : "ltr";
  return `<!DOCTYPE html><html lang="${lang}" dir="${dir}"><head><meta charSet="utf-8"/>${head}${html.slice(DOCUMENT_START.length)}`;
}

/** Pages are checked again on each visit, so a deploy shows at once. */
const REVALIDATE = "public, max-age=0, must-revalidate";

/**
 * A page's security headers. Scripts are the site's own, and its pages' inline ones by their hashes; Skia
 * compiles WebAssembly. React Native Web sets styles inline. The recitations and the refreshed catalog come
 * from our storage. No one frames the site.
 */
function securityHeaders(site: Site): Record<string, string> {
  const csp = [
    "default-src 'self'",
    `script-src 'self' 'wasm-unsafe-eval' ${site.scripts.map((hash) => `'${hash}'`).join(" ")}`.trim(),
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self' data:",
    `connect-src 'self' ${site.audio}`,
    `media-src 'self' ${site.audio}`,
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'none'",
    "frame-ancestors 'none'",
  ];
  return { "Content-Security-Policy": csp.join("; "), "X-Content-Type-Options": "nosniff" };
}

/** Arabic for a browser that asks for Arabic first, English otherwise, as the app picks (lang.ts). */
export function preferredLang(acceptLanguage: string | null): Lang {
  const first = (acceptLanguage ?? "")
    .split(",")
    .map((range) => {
      const [tag = "", ...params] = range.trim().split(";");
      const q = params.map((p) => /^\s*q=([\d.]+)\s*$/.exec(p)?.[1]).find(Boolean);
      return { tag: tag.toLowerCase(), q: q === undefined ? 1 : Number(q) };
    })
    .filter((range) => range.tag && range.q > 0)
    .sort((a, b) => b.q - a.q)[0];
  return first?.tag.split("-")[0] === "ar" ? "ar" : "en";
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
    if (url.pathname === "/") {
      const lang = preferredLang(request.headers.get("accept-language"));
      return new Response(null, {
        status: 302,
        headers: { Location: paths.listen(lang) + url.search, Vary: "Accept-Language", "Cache-Control": REVALIDATE },
      });
    }
    const known = JSON.parse(await read(url, SITE_FILE)) as Site;
    const page = pageAt(url.pathname, known.reciters);
    if (page && "redirect" in page) {
      return new Response(null, { status: 308, headers: { Location: page.redirect + url.search, "Cache-Control": REVALIDATE } });
    }
    const unlisted = page ? null : unlistedSurahAt(url.pathname, known.reciters);
    // An address without a language is missing in the browser's.
    const named = page?.lang ?? unlisted?.lang ?? langOfPath(url.pathname);
    const lang = named ?? preferredLang(request.headers.get("accept-language"));
    const html = page
      ? withHead(await read(url, shellPath(lang, shellOf(page))), lang, headTags(page))
      : unlisted
        ? withHead(await read(url, shellPath(lang, "surah")), lang, unlistedTags(lang, unlisted.surah))
        : await read(url, missingPath(lang));
    const headers = {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": REVALIDATE,
      ...securityHeaders(known),
      ...(named ? {} : { Vary: "Accept-Language" }),
    };
    return new Response(request.method === "HEAD" ? null : html, { status: page || unlisted ? 200 : 404, headers });
  };
}
