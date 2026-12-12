// Checks that the site serves the build in apps/app/dist, as listeners and
// search engines reach it. The web workflow runs it after each deploy, and for
// a commit that's already live; run it after deploying by hand too.
//
//   bun scripts/check-live.ts [https://bisawt.ieasybooks.com]
//
// - The listen page loads this build's scripts. A deploy takes a few seconds
//   to reach every location, and until it has the page is another build's, so
//   it asks again every 10 seconds, for up to two minutes.
// - The sitemap and robots.txt are this build's, byte for byte.
// - A page of each kind (the listen page, a text page, a surah's and an
//   ayah's, in one language or the other) answers with itself, in its
//   language, naming its own address, with a Content-Security-Policy that
//   lets it play from our storage, revalidated on each visit; an unknown
//   surah's address is a 404, and a hashed script is cached as immutable.
//   The hosting checks run these against the release before it's deployed.
// - Apple's and Android's app-links files are the build's, as JSON, with no
//   redirect: Apple and Google fetch them so, and follow none.
// - The sampled surah's recording plays from our storage as the site's player
//   asks for it: a ranged request from the site's origin, answered with its
//   first bytes and CORS for the site.
import { parseCatalog } from "@bisawt/catalog";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { SITE } from "../apps/app/src/paths";
import { AUDIO_BASE } from "../apps/app/src/player/config";
import { IMMUTABLE, REVALIDATE, shellPath } from "../apps/app/worker/site";
import { CATALOG_FILE } from "./catalog/paths.ts";
import { DIST } from "./web-release.ts";

export class LiveError extends Error {}

/** The files that let the apps open the site's links (apps/app/public/.well-known, docs/web-deployment.md#app-links). */
export const APP_LINKS = [".well-known/apple-app-site-association", ".well-known/assetlinks.json"];

type Fetch = (url: string, init?: RequestInit) => Promise<Response>;

/** The build's scripts, as a page loads them. */
export const scriptsOf = (html: string) => [...new Set([...html.matchAll(/src="(\/_expo\/static\/[^"]+)"/g)].map((m) => m[1]!))].sort();

const wait = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));

/** Waits until the site's listen page loads `scripts`, the build's. */
export async function waitForBuild(site: string, scripts: string[], fetchFn: Fetch, sleep = wait, attempts = 12): Promise<void> {
  let served = "";
  for (let attempt = 1; ; attempt++) {
    try {
      const response = await fetchFn(`${site}/ar?release-check=${Date.now()}`, { redirect: "manual" });
      const found = response.ok ? scriptsOf(await response.text()) : [];
      if (found.join() === scripts.join()) return;
      served = response.ok ? found.join("\n  ") || "a page without scripts" : `HTTP ${response.status}`;
    } catch (error) {
      served = (error as Error).message;
    }
    if (attempt === attempts) {
      throw new LiveError(
        `${site}/ar still serves another build after ${attempts} tries. Expected:\n  ${scripts.join("\n  ")}\nServed:\n  ${served}`,
      );
    }
    await sleep(10_000);
  }
}

/** What's wrong with the site's answer for each address it should serve as the build has it. */
export async function siteProblems(site: string, dist: string, fetchFn: Fetch): Promise<string[]> {
  const problems: string[] = [];
  const get = (path: string, init: RequestInit = {}) => fetchFn(`${site}${path}`, { redirect: "manual", ...init });
  for (const file of ["sitemap.xml", "robots.txt"]) {
    const response = await get(`/${file}`);
    if ((await response.text()) !== readFileSync(join(dist, file), "utf8")) problems.push(`/${file} isn't this build's`);
  }
  const { reciters } = parseCatalog(JSON.parse(readFileSync(CATALOG_FILE, "utf8")));
  const reciter = reciters[0]!;
  const pages: [path: string, lang: string, canonical: string][] = [
    ["/ar", "ar", "/ar"],
    ["/en/about", "en", "/en/about"],
    [`/ar/${reciter.id}/al-kahf`, "ar", `/ar/${reciter.id}/al-kahf`],
    [`/en/${reciter.id}/al-kahf/10`, "en", `/en/${reciter.id}/al-kahf`],
  ];
  for (const [path, lang, canonical] of pages) {
    const response = await get(path);
    const html = await response.text();
    if (response.status !== 200) problems.push(`${path}: HTTP ${response.status}`);
    if (!html.startsWith(`<!DOCTYPE html><html lang="${lang}"`)) problems.push(`${path} isn't in ${lang}`);
    if (!html.includes(`<link rel="canonical" href="${SITE}${canonical}"/>`))
      problems.push(`${path} doesn't name ${canonical} as its address`);
    if (!response.headers.get("content-security-policy")?.includes(`media-src 'self' ${new URL(AUDIO_BASE).origin}`))
      problems.push(`${path} has no Content-Security-Policy for our storage`);
    if (response.headers.get("cache-control") !== REVALIDATE)
      problems.push(`${path} is cached as ${response.headers.get("cache-control")}`);
  }
  for (const file of APP_LINKS) {
    const response = await get(`/${file}`);
    const body = await response.text();
    if (response.status !== 200) problems.push(`/${file}: HTTP ${response.status}, not 200`);
    else if (!response.headers.get("content-type")?.startsWith("application/json"))
      problems.push(`/${file} is served as ${response.headers.get("content-type")}, not JSON`);
    else if (body !== readFileSync(join(dist, file), "utf8")) problems.push(`/${file} isn't this build's`);
  }
  const missing = await get(`/ar/nobody/no-such-surah`);
  if (missing.status !== 404) problems.push(`an unknown surah's address answers HTTP ${missing.status}, not 404`);
  const script = scriptsOf(readFileSync(join(dist, shellPath("ar", "listen")), "utf8"))[0];
  const cached = script && (await get(script)).headers.get("cache-control");
  if (cached !== IMMUTABLE) problems.push(`${script} is cached as ${cached}`);
  return problems;
}

/** What's wrong with how our storage gives the site's player the first reciter's Al-Kahf. */
async function audioProblems(fetchFn: Fetch): Promise<string[]> {
  const problems: string[] = [];
  const { reciters } = parseCatalog(JSON.parse(readFileSync(CATALOG_FILE, "utf8")));
  const file = reciters[0]!.surahs[17]!.file;
  const audio = await fetchFn(`${AUDIO_BASE}/${file}`, { headers: { Range: "bytes=0-1023", Origin: SITE } });
  if (audio.status !== 206) problems.push(`${file}: HTTP ${audio.status} for a range, not 206`);
  if (audio.headers.get("access-control-allow-origin") !== SITE) problems.push(`${file} isn't served with CORS for ${SITE}`);
  if ((await audio.arrayBuffer()).byteLength !== 1024) problems.push(`${file} didn't give its first 1,024 bytes`);
  return problems;
}

if (import.meta.main) {
  const site = process.argv[2] ?? SITE;
  try {
    await waitForBuild(site, scriptsOf(readFileSync(join(DIST, shellPath("ar", "listen")), "utf8")), fetch);
    const problems = [...(await siteProblems(site, DIST, fetch)), ...(await audioProblems(fetch))];
    if (problems.length)
      throw new LiveError(`${site} doesn't serve this build as it should:\n${problems.map((p) => `  - ${p}`).join("\n")}`);
    console.log(`${site} serves this build: its pages, sitemap, app links, caching and 404s, and a recording from ${AUDIO_BASE}`);
  } catch (error) {
    if (!(error instanceof LiveError)) throw error;
    console.error(`::error::${error.message.replaceAll("\n", "%0A")}`);
    process.exit(1);
  }
}
