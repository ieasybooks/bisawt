// Finishes the web export (apps/app/dist) for the bisawt-web Worker
// (apps/app/wrangler.jsonc and worker/index.ts). `bun run web:build` runs it
// after Expo's export; it changes no file whose name carries its hash.
//
// - The pages the Worker serves, moved under _worker/, which no address serves
//   as it is: each language's listen page, text pages, surah page and app
//   page. Every
//   surah's page renders the same (docs/web-deployment.md), and so does an
//   ayah's, which it checks, since the Worker serves both from one. Expo's
//   other copies, under group names and for the routes' own names, go.
// - Each language's not-found page, which the Worker serves as a 404: a page
//   of its own, without the app's scripts, which would read its address as a
//   surah's.
// - _worker/site.json: the catalog's reciters, which say which addresses are
//   pages, the pages' inline scripts by hash for the Content-Security-Policy,
//   the audio address the app was built with, and the stores that list the
//   apps, without which there is no app page. It fails if the build has the
//   stores' stand-in IDs, which are the browser checks' (src/stores/stores.ts).
// - The surahs' pictures, under surahs/, for link previews.
// - sitemap.xml, every page in both languages, and robots.txt.
// - Asset addresses. Cloudflare answers an address with @ or + with a redirect
//   to its percent-encoded form, a round trip before each font, so the export
//   names its assets by plain addresses (apps/app/plugins/plain-asset-paths.js).
//   It fails if a page, script or style sheet still names one that would be.
// - _headers. Files whose names carry their content's hash (_expo/static,
//   assets) are cached for a year as immutable; it fails if one has no hash.
//   Apple's app-links file (.well-known/apple-app-site-association, from
//   apps/app/public as the export copies it) has no extension, and is JSON.
//   Everything else keeps Workers' default, revalidated on each visit, so a
//   deploy shows at once. A missing file reaches the Worker, which answers
//   with the not-found page, so the rules never cover a 404.
//
// It fails, writing what it has so far, if the export is outside Workers'
// static asset limits or a page isn't as the Worker expects it.
//
//   bun scripts/web-release.ts
import { parseCatalog, ReciterInfo, SURAHS } from "@bisawt/catalog";
import { createHash } from "node:crypto";
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, relative, sep } from "node:path";
import { PAGES } from "../apps/app/src/about/texts";
import { dirOf, LANGS, t, type Lang } from "../apps/app/src/i18n";
import { iconTags, missingTags, surahPicture } from "../apps/app/src/pages";
import { paths } from "../apps/app/src/paths";
import { SITE } from "../apps/app/src/site";
import { AUDIO_BASE } from "../apps/app/src/player/config";
import { LISTED, STAND_IN } from "../apps/app/src/stores/stores";
import { gradientOf, STATIC_SKY, STOPS } from "../apps/app/src/theme/sky";
import {
  DOCUMENT_START,
  HASH,
  HASHED_DIRS,
  IMMUTABLE,
  missingPath,
  shellPath,
  SITE_FILE,
  WORKER_DIR,
  type Shell,
  type Site,
} from "../apps/app/worker/site";
import { CATALOG_FILE, REPO } from "./catalog/paths.ts";

const APP = join(REPO, "apps/app");
export const DIST = join(APP, "dist");

/** Workers' static assets: at most this many files in a version, each at most this large. */
const MAX_FILES = 20_000;
const MAX_FILE_BYTES = 25 * 2 ** 20;

function* files(dir: string): Generator<string> {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) yield* files(path);
    else yield path;
  }
}

const read = (path: string) => readFileSync(path, "utf8");
function write(path: string, text: string) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, text);
}

/** The pages the Worker serves, by where the export rendered them: Expo names a dynamic route's page by its route. */
const exportedPages = (lang: Lang): [from: string, shell: Shell][] => [
  [`${lang}/index.html`, "listen"],
  ...PAGES.map((name): [string, Shell] => [`${lang}/${name}.html`, name]),
  [`${lang}/[reciter]/[surah].html`, "surah"],
  [`${lang}/app.html`, "app"],
];

/** Moves the pages the Worker serves under _worker/, and removes every other page Expo wrote. */
export function takePages(dist: string) {
  for (const lang of LANGS) {
    const ayah = join(dist, lang, "[reciter]/[surah]/[ayah].html");
    const surah = join(dist, lang, "[reciter]/[surah].html");
    if (read(ayah) !== read(surah)) {
      throw new Error(`${relative(dist, ayah)} renders otherwise than its surah's page, which the Worker serves for both`);
    }
    for (const [from, shell] of exportedPages(lang)) {
      const html = read(join(dist, from));
      if (!html.startsWith(DOCUMENT_START)) throw new Error(`${from} doesn't start as app/+html.tsx writes it: ${html.slice(0, 80)}`);
      write(join(dist, shellPath(lang, shell)), html);
    }
  }
  for (const file of [...files(dist)]) {
    if (file.endsWith(".html") && relative(dist, file).split(sep)[0] !== WORKER_DIR) rmSync(file);
  }
  for (const dir of [...LANGS, "[lang]"]) if (existsSync(join(dist, dir))) rmSync(join(dist, dir), { recursive: true });
}

/** The pages' inline scripts, as Content-Security-Policy hashes. */
export function inlineScripts(pages: readonly string[]): string[] {
  const hashes = new Set<string>();
  for (const html of pages) {
    for (const [, script] of html.matchAll(/<script(?![^>]*\ssrc=)[^>]*>([^<]*)<\/script>/g)) {
      hashes.add(`sha256-${createHash("sha256").update(script!).digest("base64")}`);
    }
  }
  return [...hashes].sort();
}

/**
 * The page for an address that names none, in its language: a line and a way to the listen page, on the morning
 * sky the pages show before they know the time, in the system's font, so it loads nothing more.
 */
export function missingPage(lang: Lang): string {
  const sky = gradientOf(STATIC_SKY)
    .map((colour, i) => `${colour} ${STOPS[i]! * 100}%`)
    .join(", ");
  const css = [
    "html, body { height: 100%; margin: 0; }",
    `body { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 10px; padding: 24px; box-sizing: border-box; background: ${STATIC_SKY.h} linear-gradient(180deg, ${sky}); color: ${STATIC_SKY.ink}; font-family: system-ui, sans-serif; text-align: center; }`,
    "h1 { margin: 0; font-size: 20px; font-weight: 500; }",
    "p { margin: 0; opacity: 0.7; }",
    "a { margin-top: 14px; color: inherit; }",
  ].join("\n");
  return [
    `<!DOCTYPE html><html lang="${lang}" dir="${dirOf(lang)}"><head><meta charSet="utf-8"/>`,
    '<meta name="viewport" content="width=device-width, initial-scale=1"/>',
    `<meta name="theme-color" content="${STATIC_SKY.t}"/>`,
    missingTags(lang),
    iconTags,
    `<style>\n${css}\n</style></head><body>`,
    `<h1>${t(lang, "notFound")}</h1><p>${t(lang, "notFoundNote")}</p><a href="${paths.listen(lang)}">${t(lang, "toListen")}</a>`,
    "</body></html>\n",
  ].join("");
}

/** Every page's address, each with its address in each language. */
export function sitemap(reciters: readonly { id: string }[]): string {
  const pages: ((lang: Lang) => string)[] = [
    paths.listen,
    ...PAGES.map((name) => paths[name]),
    ...reciters.flatMap(({ id }) => SURAHS.map((_, i) => (lang: Lang) => paths.surah(lang, id, i + 1))),
  ];
  const urls = pages.flatMap((pathIn) => {
    // Arabic for any other language, the app's own, as each page's head says (headTags in src/pages.ts).
    const alternates = [...LANGS.map((lang) => [lang, pathIn(lang)]), ["x-default", pathIn("ar")]].map(
      ([hreflang, path]) => `<xhtml:link rel="alternate" hreflang="${hreflang}" href="${SITE}${path}"/>`,
    );
    return LANGS.map((lang) => `<url><loc>${SITE}${pathIn(lang)}</loc>${alternates.join("")}</url>`);
  });
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">',
    ...urls,
    "</urlset>",
    "",
  ].join("\n");
}

const robots = () => `User-agent: *\nAllow: /\n\nSitemap: ${SITE}/sitemap.xml\n`;

/** Apple's app-links file, which names no type by its extension (docs/web-deployment.md#app-links). */
const APPLE_APP_LINKS = ".well-known/apple-app-site-association";

/** _headers: the hashed files cached as immutable, which fails if one has no hash in its name, and Apple's app-links file as JSON. */
export function headersFor(dist: string): string {
  const unhashed = HASHED_DIRS.filter((dir) => existsSync(join(dist, dir)))
    .flatMap((dir) => [...files(join(dist, dir))])
    .filter((file) => !HASH.test(file.split(sep).pop()!));
  if (unhashed.length) {
    throw new Error(
      `files without a content hash in their names, which can't be cached as immutable: ${unhashed.map((f) => relative(dist, f)).join(", ")}`,
    );
  }
  return [
    ...HASHED_DIRS.map((dir) => `/${dir}/*\n  Cache-Control: ${IMMUTABLE}`),
    `/${APPLE_APP_LINKS}\n  Content-Type: application/json`,
    "/*\n  X-Content-Type-Options: nosniff",
    "",
  ].join("\n\n");
}

const NAMES_ASSETS = /\.(html|js|css)$/;
const ASSET_URL = /\/assets\/[^"'()\s\\]+/g;
/** Characters an address would have to percent-encode. */
const ENCODED = /[^A-Za-z0-9._~/-]/;

/**
 * Each "page or script: address" naming a file under assets/ by an address that Cloudflare answers with a
 * redirect to its percent-encoded form. The web export names none (apps/app/plugins/plain-asset-paths.js).
 */
export function encodedAssetAddresses(dist: string): string[] {
  const found = new Set<string>();
  for (const file of files(dist)) {
    if (!NAMES_ASSETS.test(file)) continue;
    for (const [url] of read(file).matchAll(ASSET_URL)) {
      if (ENCODED.test(url) && existsSync(join(dist, url))) found.add(`${relative(dist, file)}: ${url}`);
    }
  }
  return [...found].sort();
}

/** What keeps the export from Workers' static assets: too many files, or one too large. */
export function limitProblems(dist: string): string[] {
  const all = [...files(dist)];
  const problems = all
    .filter((file) => statSync(file).size > MAX_FILE_BYTES)
    .map((file) => `${relative(dist, file)} is ${(statSync(file).size / 2 ** 20).toFixed(1)} MiB, over ${MAX_FILE_BYTES / 2 ** 20} MiB`);
  if (all.length > MAX_FILES) problems.push(`${all.length} files, over ${MAX_FILES}`);
  return problems;
}

if (import.meta.main) {
  if (!existsSync(join(DIST, "_expo"))) throw new Error(`${DIST} isn't a web export: run bun run web:build`);
  if (existsSync(join(DIST, WORKER_DIR))) throw new Error(`${DIST} is finished already: run bun run web:build`);
  if (STAND_IN)
    throw new Error("the release never offers the apps from stand-in store IDs: build it without EXPO_PUBLIC_BISAWT_STAND_IN_STORES");
  const encoded = encodedAssetAddresses(DIST);
  if (encoded.length) {
    throw new Error(
      `the export names assets by addresses Cloudflare redirects; export with BISAWT_WEB_EXPORT=1 (apps/app/metro.config.js):\n${encoded.map((e) => `  - ${e}`).join("\n")}`,
    );
  }
  takePages(DIST);
  const shells = LANGS.flatMap((lang) => exportedPages(lang).map(([, shell]) => read(join(DIST, shellPath(lang, shell)))));
  for (const lang of LANGS) write(join(DIST, missingPath(lang)), missingPage(lang));
  const reciters = parseCatalog(JSON.parse(read(CATALOG_FILE))).reciters.map((reciter) => ReciterInfo.parse(reciter));
  const site: Site = { reciters, scripts: inlineScripts(shells), audio: new URL(AUDIO_BASE).origin, stores: [...LISTED] };
  write(join(DIST, SITE_FILE), JSON.stringify(site));
  SURAHS.forEach((_, i) => {
    const picture = surahPicture(i + 1);
    mkdirSync(dirname(join(DIST, picture)), { recursive: true });
    copyFileSync(join(APP, "assets", picture), join(DIST, picture));
  });
  const map = sitemap(reciters);
  write(join(DIST, "sitemap.xml"), map);
  write(join(DIST, "robots.txt"), robots());
  write(join(DIST, "_headers"), headersFor(DIST));
  const problems = limitProblems(DIST);
  if (problems.length) throw new Error(`the export doesn't fit Workers' static assets:\n${problems.map((p) => `  - ${p}`).join("\n")}`);
  const count = [...files(DIST)].length;
  console.log(
    `web: ${LANGS.length * exportedPages("ar").length} pages and ${LANGS.length} not-found pages for the Worker, ` +
      `${reciters.length} reciters, ${SURAHS.length} surah pictures, a sitemap of ${(map.match(/<loc>/g) ?? []).length} addresses; ${count} files`,
  );
}
