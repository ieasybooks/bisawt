// How the release in apps/app/dist is laid out and cached: what
// scripts/web-release.ts writes, the Worker (serve.ts) and Workers' static
// assets serve, and scripts/check-live.ts finds on the site after a deploy.
import type { ReciterInfo } from "@bisawt/catalog";
import type { PageName } from "../src/about/texts";
import type { Lang } from "../src/i18n";
import type { Store } from "../src/stores/stores";

/** Where the release keeps what only the Worker reads, which no address serves as it is (wrangler.jsonc's run_worker_first). */
export const WORKER_DIR = "_worker";

/** What the release tells the Worker about the build. */
export type Site = {
  /** The catalog's reciters, as the build ships them. */
  reciters: ReciterInfo[];
  /** The inline scripts of the pages, as Content-Security-Policy hashes ('sha256-…'). */
  scripts: string[];
  /** Where the app plays recitations and refreshes its catalog from. */
  audio: string;
  /** The stores that list the apps (src/stores/stores.ts): the app page is served only once one does. */
  stores: Store[];
};
export const SITE_FILE = `/${WORKER_DIR}/site.json`;

/** How every page the export renders starts (app/+html.tsx); the Worker writes a page's head right after, ahead of its styles. */
export const DOCUMENT_START = '<!DOCTYPE html><html><head><meta charSet="utf-8"/>';

/** The pages the export renders that the Worker serves, in each language: the listen page, a surah's, each text page, and the app page. */
export type Shell = "listen" | "surah" | PageName | "app";
export const shellPath = (lang: Lang, shell: Shell) => `/${WORKER_DIR}/${lang}/${shell}.html`;
/** The page for an address that names none, in each language. */
export const missingPath = (lang: Lang) => `/${WORKER_DIR}/${lang}/404.html`;

/** Pages are checked again on each visit, so a deploy shows at once, as Cloudflare checks every file whose name doesn't change with its content. */
export const REVALIDATE = "public, max-age=0, must-revalidate";
/** Files whose names carry their content's hash, under these folders, are cached for a year. */
export const IMMUTABLE = "public, max-age=31536000, immutable";
export const HASHED_DIRS = ["_expo/static", "assets"];
export const HASH = /[0-9a-f]{32}/;
