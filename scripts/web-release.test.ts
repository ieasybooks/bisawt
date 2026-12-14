import { SURAHS } from "@bisawt/catalog";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, relative } from "node:path";
import { afterEach, expect, test } from "vitest";
import { headTags, pageAt, type WebPage } from "../apps/app/src/pages";
import { SITE } from "../apps/app/src/site";
import { STATIC_SKY } from "../apps/app/src/theme/sky";
import { DOCUMENT_START } from "../apps/app/worker/site";
import { encodedAssetAddresses, headersFor, inlineScripts, limitProblems, missingPage, sitemap, takePages } from "./web-release.ts";

const dirs: string[] = [];
afterEach(() => dirs.splice(0).forEach((dir) => rmSync(dir, { recursive: true })));

/** An export with `files`, by path. */
function exported(files: Record<string, string>): string {
  const dist = mkdtempSync(join(tmpdir(), "web-release-"));
  dirs.push(dist);
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(dist, path)), { recursive: true });
    writeFileSync(join(dist, path), text);
  }
  return dist;
}

const page = (name: string) => `${DOCUMENT_START}</head><body>${name}</body></html>`;
/** The pages Expo writes for the app's routes, in a language, with the copies the Worker doesn't serve. */
const pagesIn = (lang: string, surah = page(`${lang} surah`)) => ({
  [`${lang}/index.html`]: page(`${lang} listen`),
  [`${lang}/(listen)/index.html`]: page(`${lang} listen`),
  ...Object.fromEntries(["about", "support", "privacy", "terms"].map((name) => [`${lang}/${name}.html`, page(`${lang} ${name}`)])),
  [`${lang}/[reciter]/[surah].html`]: surah,
  [`${lang}/[reciter]/[surah]/[ayah].html`]: page(`${lang} surah`),
  [`${lang}/(listen)/[reciter]/[surah].html`]: surah,
  [`${lang}/app.html`]: page(`${lang} app`),
});

const all = (dir: string): string[] =>
  readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => relative(dir, join(entry.parentPath, entry.name)))
    .sort();

test("keeps each language's pages for the Worker, and no other page", () => {
  const dist = exported({
    ...pagesIn("ar"),
    ...pagesIn("en"),
    "index.html": page("start"),
    "+not-found.html": "x",
    "[lang]/about.html": "x",
    "_expo/static/js/web/entry.js": "",
  });
  takePages(dist);
  expect(all(dist)).toEqual([
    "_expo/static/js/web/entry.js",
    ...["ar", "en"].flatMap((lang) =>
      ["about", "app", "listen", "privacy", "support", "surah", "terms"].map((name) => `_worker/${lang}/${name}.html`),
    ),
  ]);
  expect(readFileSync(join(dist, "_worker/en/surah.html"), "utf8")).toBe(page("en surah"));
});

test("turns away an ayah's page that isn't its surah's, or a page not as app/+html.tsx starts it", () => {
  expect(() => takePages(exported({ ...pagesIn("ar", page("another")), ...pagesIn("en") }))).toThrow("renders otherwise");
  const odd = exported({ ...pagesIn("ar"), ...pagesIn("en"), "en/about.html": "<html>" });
  expect(() => takePages(odd)).toThrow("en/about.html doesn't start");
  expect(existsSync(join(odd, "_worker/en/about.html"))).toBe(false);
});

test("hashes the pages' inline scripts, once each, and not their scripts by address", () => {
  const script = "globalThis.__EXPO_ROUTER_HYDRATE__=true;";
  const html = `<script defer="" src="/_expo/static/js/web/entry.js"></script><script id="_R_">${script}</script>`;
  // The script's SHA-256, in base64, as a Content-Security-Policy names it.
  expect(inlineScripts([html, html])).toEqual(["sha256-67fhrP0+BkBqmgGGXTtgiVO/9EQs3QruYNU/7fnRkI8="]);
});

test("the not-found page keeps out of search and leads to the listen page, in its language", () => {
  const ar = missingPage("ar");
  expect(ar).toContain('<html lang="ar" dir="rtl">');
  expect(ar).toContain('<meta name="robots" content="noindex"/>');
  expect(ar).toContain(`<meta name="theme-color" content="${STATIC_SKY.t}"/>`);
  expect(ar).toContain('<a href="/ar">عد إلى الاستماع</a>');
  expect(ar).not.toContain("<script");
});

test("the sitemap lists every page in both languages, each with both its addresses", () => {
  const xml = sitemap([{ id: "alafasy" }, { id: "muaiqly" }]);
  const locs = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
  expect(locs).toHaveLength(2 * (1 + 4 + 2 * SURAHS.length));
  expect(locs).toContain("https://bisawt.ieasybooks.com/ar/muaiqly/an-nas");
  expect(xml).toContain(
    '<url><loc>https://bisawt.ieasybooks.com/en/about</loc><xhtml:link rel="alternate" hreflang="ar" href="https://bisawt.ieasybooks.com/ar/about"/><xhtml:link rel="alternate" hreflang="en" href="https://bisawt.ieasybooks.com/en/about"/><xhtml:link rel="alternate" hreflang="x-default" href="https://bisawt.ieasybooks.com/ar/about"/></url>',
  );
});

test("the sitemap gives other languages the page each page's head gives them", () => {
  const alafasy = { id: "alafasy", name: { ar: "مشاري العفاسي", en: "Mishary Alafasy" }, style: "murattal" } as const;
  const xml = sitemap([alafasy]);
  const xDefault = /hreflang="x-default" href="([^"]+)"/;
  for (const path of ["/en", "/ar/privacy", "/en/alafasy/al-kahf", "/ar/alafasy/al-kahf"]) {
    const url = xml.split("\n").find((line) => line.startsWith(`<url><loc>${SITE}${path}</loc>`))!;
    expect(xDefault.exec(url)![1], path).toBe(xDefault.exec(headTags(pageAt(path, [alafasy]) as WebPage))![1]);
  }
});

test("caches the hashed files as immutable, and turns away one without its hash", () => {
  const hash = "0123456789abcdef0123456789abcdef";
  const headers = headersFor(exported({ [`_expo/static/js/web/entry-${hash}.js`]: "", [`assets/font.${hash}.ttf`]: "" }));
  expect(headers).toContain("/_expo/static/*\n  Cache-Control: public, max-age=31536000, immutable");
  expect(headers).toContain("/assets/*\n  Cache-Control: public, max-age=31536000, immutable");
  // Apple reads its app-links file only as JSON, and its name has no extension to say so.
  expect(headers).toContain("/.well-known/apple-app-site-association\n  Content-Type: application/json");
  expect(() => headersFor(exported({ "assets/font.ttf": "" }))).toThrow("assets/font.ttf");
});

test("finds assets named by addresses Cloudflare would redirect", () => {
  const font = "/assets/__node_modules/.bun/@expo-google-fonts+inter@0.4.2/Inter.ttf";
  const dist = exported({
    [font]: "",
    "_worker/ar/listen.html": `<link href="${font}"/>`,
    "assets/_plain/Inter.ttf": "",
    "x.js": '"/assets/_plain/Inter.ttf"',
  });
  expect(encodedAssetAddresses(dist)).toEqual([`_worker/ar/listen.html: ${font}`]);
});

test("a file over Workers' size for static assets is a problem", () => {
  expect(limitProblems(exported({ "a.wasm": "x".repeat(26 * 2 ** 20) }))).toEqual(["a.wasm is 26.0 MiB, over 25 MiB"]);
  expect(limitProblems(exported({ "a.wasm": "x" }))).toEqual([]);
});
