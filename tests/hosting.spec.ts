import { expect, test, type APIResponse, type Page } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { gzipSync } from "node:zlib";
import { AUDIO_BASE } from "../apps/app/src/player/config.ts";
import { SITE_FILE, type Site } from "../apps/app/worker/site.ts";

// The release as Cloudflare serves it (playwright.hosting.config.ts): each
// kind of address, its head and its 404, how each kind of file is cached, the
// pages under their Content-Security-Policy, and the size of a first visit.
// Build it first with `bun run web:build`.
const REVALIDATE = "public, max-age=0, must-revalidate";
const IMMUTABLE = "public, max-age=31536000, immutable";
const DIST = join(import.meta.dirname, "../apps/app/dist");
const SITE = "https://bisawt.ieasybooks.com";
const site = JSON.parse(readFileSync(join(DIST, SITE_FILE), "utf8")) as Site;
const reciters = site.reciters.length;
/** Whether a store lists the apps, as the release says (scripts/web-release.ts). */
const offered = site.stores.length > 0;

const header = (r: APIResponse, name: string) => r.headers()[name];
const html = async (r: APIResponse) => {
  const text = await r.text();
  const pick = (pattern: RegExp) => pattern.exec(text)?.[1];
  return {
    lang: pick(/^<!DOCTYPE html><html lang="(\w+)"/),
    dir: pick(/^<!DOCTYPE html><html lang="\w+" dir="(\w+)"/),
    title: pick(/<title>([^<]*)<\/title>/),
    canonical: pick(/<link rel="canonical" href="([^"]+)"\/>/),
  };
};

// The checks stay off the audio bucket, as the browser checks do (web.spec.ts): the pages play from it.
test.beforeEach(({ page }) => page.route(`${AUDIO_BASE}/**`, (route) => route.abort()));

test("each kind of address answers with its page, in its language, under its own title and address", async ({ request }) => {
  const pages: [path: string, lang: string, title: string, canonical: string][] = [
    ["/ar", "ar", "بصوت · استمع إلى القرآن الكريم", "/ar"],
    ["/en/privacy", "en", "Privacy policy · Bisawt", "/en/privacy"],
    ["/ar/alafasy/al-kahf", "ar", "الكهف · مشاري العفاسي · بصوت", "/ar/alafasy/al-kahf"],
    ["/en/muaiqly/an-nas", "en", "An-Nas · Maher Al-Muaiqly · Bisawt", "/en/muaiqly/an-nas"],
    ["/en/alafasy/al-kahf/10", "en", "Al-Kahf, ayah 10 · Mishary Alafasy · Bisawt", "/en/alafasy/al-kahf"],
  ];
  for (const [path, lang, title, canonical] of pages) {
    const r = await request.get(path, { maxRedirects: 0 });
    expect(r.status(), path).toBe(200);
    expect(header(r, "content-type"), path).toBe("text/html; charset=utf-8");
    expect(header(r, "cache-control"), path).toBe(REVALIDATE);
    expect(header(r, "content-security-policy"), path).toContain(`media-src 'self' ${new URL(AUDIO_BASE).origin}`);
    expect(await html(r), path).toEqual({ lang, dir: lang === "ar" ? "rtl" : "ltr", title, canonical: SITE + canonical });
  }
});

test("the live check finds nothing wrong with the release, so a deploy it fails is the deploy's", ({ baseURL }) => {
  // Run by Bun, as the live check is: Playwright's loader can't read the catalog's JSON it imports. Bun is kept off the
  // .env files Playwright doesn't read, and stopped if it hangs: the check's own time can't run out while it waits.
  const check = `import { siteProblems } from "./scripts/check-live.ts";
    console.log(JSON.stringify(await siteProblems(${JSON.stringify(baseURL)}, ${JSON.stringify(DIST)}, fetch)));`;
  const problems = execFileSync("bun", ["--no-env-file", "--eval", check], {
    cwd: join(import.meta.dirname, ".."),
    encoding: "utf8",
    timeout: 30_000,
  });
  expect(JSON.parse(problems)).toEqual([]);
});

test("an unknown surah or ayah is a 404 page in its language, and so is any other address", async ({ request }) => {
  for (const [path, lang] of [
    ["/en/alafasy/al-kahaf", "en"],
    ["/en/alafasy/al-kahf/111", "en"],
    ["/ar/listen", "ar"],
    ["/wp-login.php", "ar"],
  ]) {
    const r = await request.get(path!, { headers: { "Accept-Language": "en" } });
    expect(r.status(), path).toBe(404);
    expect(header(r, "cache-control"), path).toBe(REVALIDATE);
    expect((await html(r)).lang, path).toBe(lang);
    expect(await r.text(), path).toContain('<meta name="robots" content="noindex"/>');
  }
});

test("Apple's and Android's app-links files answer as they are, as JSON, without a redirect", async ({ request }) => {
  for (const file of ["apple-app-site-association", "assetlinks.json"]) {
    const r = await request.get(`/.well-known/${file}`, { maxRedirects: 0 });
    expect(r.status(), file).toBe(200);
    expect(header(r, "content-type"), file).toMatch(/^application\/json/);
    expect(await r.json(), file).toEqual(JSON.parse(readFileSync(join(DIST, "../public/.well-known", file), "utf8")));
  }
});

test("until a store lists the apps, nothing points to one: no banner, no bar, no app page", async ({ request }) => {
  test.skip(offered, "a store lists the apps");
  for (const path of ["/ar/alafasy/al-kahf", "/en"]) {
    const html = await (await request.get(path)).text();
    for (const offer of ["apple-itunes-app", "app-banner", "apps.apple.com", "play.google.com", "appgallery.huawei.com"])
      expect(html, `${path}: ${offer}`).not.toContain(offer);
  }
  for (const path of ["/app", "/ar/app", "/en/app"]) expect((await request.get(path, { maxRedirects: 0 })).status(), path).toBe(404);
});

test("once a store lists the apps, /app goes to the app page, which keeps out of search", async ({ request }) => {
  test.skip(!offered, "no store lists the apps yet");
  const share = await request.get("/app", { maxRedirects: 0, headers: { Cookie: "lang=en" } });
  expect([share.status(), header(share, "location")]).toEqual([302, "/en/app"]);
  const r = await request.get("/en/app");
  expect(r.status()).toBe(200);
  expect(await html(r)).toMatchObject({ lang: "en", title: "The Bisawt app" });
  expect(await r.text()).toContain('<meta name="robots" content="noindex"/>');
});

test("a reciter the site doesn't list yet gets the surah's page, kept out of search", async ({ request }) => {
  const r = await request.get("/ar/newcomer/al-kahf");
  expect(r.status()).toBe(200);
  expect(await html(r)).toMatchObject({ lang: "ar", title: "الكهف · بصوت" });
  expect(await r.text()).toContain('<meta name="robots" content="noindex"/>');
});

test("the bare domain goes to the listen page in the language chosen, or Arabic, and a moved address to its page", async ({ request }) => {
  const to = async (path: string, headers: Record<string, string> = {}) => {
    const r = await request.get(path, { maxRedirects: 0, headers });
    return [r.status(), header(r, "location")];
  };
  expect(await to("/", { "Accept-Language": "en" })).toEqual([302, "/ar"]);
  expect(await to("/", { Cookie: "lang=en" })).toEqual([302, "/en"]);
  expect(await to("/ar/")).toEqual([308, "/ar"]);
  expect(await to("/en/alafasy/18/10")).toEqual([308, "/en/alafasy/al-kahf/10"]);
});

test("files whose names carry their hash are cached as immutable, and a page names every file by an address served as it is", async ({
  request,
}) => {
  const scripts = readdirSync(join(DIST, "_expo/static/js/web"));
  expect(scripts.length).toBeGreaterThan(114);
  for (const name of scripts.slice(0, 10)) {
    const r = await request.get(`/_expo/static/js/web/${name}`);
    expect(header(r, "cache-control"), name).toBe(IMMUTABLE);
    expect(header(r, "content-type"), name).toContain("javascript");
  }
  const page = await (await request.get("/ar/alafasy/al-kahf")).text();
  const named = [...page.matchAll(/(?:src|href)="(\/(?:_expo|assets)\/[^"]+)"/g)].map((m) => m[1]!);
  expect(named.some((path) => path.endsWith(".ttf"))).toBe(true);
  for (const path of named) {
    const r = await request.get(path, { maxRedirects: 0 });
    expect(r.status(), path).toBe(200);
    expect(header(r, "cache-control"), path).toBe(IMMUTABLE);
  }
});

test("a missing file is a 404 that isn't cached, and the Worker's own files aren't served", async ({ request }) => {
  for (const path of [`/_expo/static/js/web/gone-${"0".repeat(32)}.js`, "/_worker/site.json", "/_worker/ar/surah.html"]) {
    const r = await request.get(path);
    expect(r.status(), path).toBe(404);
    expect(header(r, "cache-control"), path).toBe(REVALIDATE);
  }
});

test("the sitemap lists every page once, each a page the Worker serves as it is, and a sample answers; robots.txt names it, and the surahs' pictures are there", async ({
  request,
}) => {
  const sitemap = await request.get("/sitemap.xml");
  expect(header(sitemap, "cache-control")).toBe(REVALIDATE);
  const paths = [...(await sitemap.text()).matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => new URL(m[1]!).pathname);
  expect(paths).toHaveLength(2 * (1 + 4 + reciters * 114));
  expect(new Set(paths).size).toBe(paths.length);
  // Every address, read as the Worker reads it (pageAt), is a page in its own right: not a redirect, a reciter the
  // site doesn't list, an ayah's address, the app page or nothing. Run by Bun, as the live check is above.
  const read = `import { pageAt } from "./apps/app/src/pages.ts";
    const { paths, reciters } = JSON.parse(await Bun.stdin.text());
    const own = (page) => page && "kind" in page && page.kind !== "app" && (page.kind !== "surah" || page.ayah === null);
    console.log(JSON.stringify(paths.filter((path) => !own(pageAt(path, reciters)))));`;
  const strays = execFileSync("bun", ["--no-env-file", "--eval", read], {
    cwd: join(import.meta.dirname, ".."),
    input: JSON.stringify({ paths, reciters: site.reciters }),
    encoding: "utf8",
    timeout: 30_000,
  });
  expect(JSON.parse(strays)).toEqual([]);
  // Over HTTP: the listen and text pages in both languages, and a surah of each reciter, in one language or the other.
  const surahs = paths.filter((path) => path.split("/").length === 4);
  const ids = [...new Set(surahs.map((path) => path.split("/")[2]!))];
  const sample = [
    ...paths.filter((path) => path.split("/").length < 4),
    ...ids.map((id, i) => surahs.filter((path) => path.split("/")[2] === id)[(i * 41) % 228]!),
  ];
  expect(sample).toHaveLength(10 + reciters);
  for (const path of sample) expect((await request.get(path, { maxRedirects: 0 })).status(), path).toBe(200);
  expect(await (await request.get("/robots.txt")).text()).toContain(`Sitemap: ${SITE}/sitemap.xml`);
  const picture = await request.get("/surahs/018.png");
  expect([picture.status(), header(picture, "content-type")]).toEqual([200, "image/png"]);
});

test("every page, the not-found one too, names the site's icons, which are served as pictures", async ({ request }) => {
  const types = { "/favicon.ico": "image/vnd.microsoft.icon", "/favicon.svg": "image/svg+xml", "/apple-touch-icon.png": "image/png" };
  for (const path of ["/ar", "/en/alafasy/al-kahf", "/en/terms", "/ar/listen"]) {
    const page = await (await request.get(path)).text();
    const named = [...page.matchAll(/<link rel="(?:icon|apple-touch-icon)"[^>]* href="([^"]+)"/g)].map((m) => m[1]);
    expect(named.sort(), path).toEqual(Object.keys(types).sort());
  }
  for (const [path, type] of Object.entries(types)) {
    const icon = await request.get(path);
    expect([icon.status(), header(icon, "content-type")], path).toEqual([200, type]);
  }
});

/** Opens `path` once its page has come alive, gathering what the browser complains of: Content-Security-Policy violations and errors. */
async function visit(page: Page, path: string): Promise<string[]> {
  const complaints: string[] = [];
  await page.addInitScript(() =>
    document.addEventListener("securitypolicyviolation", (e) => console.error(`CSP ${e.violatedDirective} ${e.blockedURI}`)),
  );
  // The audio bucket, kept off above, fails to load as it would offline.
  page.on("console", (m) => m.type() === "error" && !m.location().url.startsWith(AUDIO_BASE) && complaints.push(m.text()));
  page.on("pageerror", (e) => complaints.push(e.message));
  await page.goto(path);
  await page.locator('[data-hydrated="true"]').waitFor();
  return complaints;
}

test("pages run under their Content-Security-Policy, Skia's ayat included, with nothing refused", async ({ page }) => {
  const complaints = await visit(page, "/en/alafasy/al-kahf/10");
  await expect(page.locator("canvas").first()).toBeAttached({ timeout: 30_000 });
  expect(complaints.filter((c) => !c.startsWith("Failed to load resource"))).toEqual([]);
});

test("a surah's link opens that surah, though the page was rendered with another", async ({ page, isMobile }) => {
  test.skip(isMobile, "the same on phones, where the ayat cover the dial");
  await visit(page, "/ar/muaiqly/al-baqarah");
  await expect(page.getByRole("slider", { name: "السور" })).toHaveAttribute("aria-valuetext", /^البقرة،/);
  await page.waitForTimeout(1000);
  await expect(page).toHaveURL(/\/ar\/muaiqly\/al-baqarah$/);
});

/** What a first visit to `path` downloads, compressed as Cloudflare sends it (gzip here), each file once, and the surahs' texts among it. */
async function firstLoad(page: Page, path: string) {
  const sizes = new Map<string, number>();
  const pending: Promise<void>[] = [];
  page.on("response", (r) => {
    if (r.url().startsWith(AUDIO_BASE)) return;
    pending.push(
      r.body().then(
        (body) => void sizes.set(r.url(), gzipSync(body).length),
        () => {},
      ),
    );
  });
  await visit(page, path);
  await page.waitForLoadState("networkidle");
  await Promise.all(pending);
  const texts = [...sizes.keys()].flatMap((url) => /\/_expo\/static\/js\/web\/(\d{3})-[0-9a-f]{32}\.js$/.exec(url)?.[1] ?? []).map(Number);
  return { bytes: [...sizes.values()].reduce((sum, size) => sum + size, 0), texts: texts.sort((a, b) => a - b) };
}

test("a first visit stays small: the listen page loads no surah's text but the playing one's, and the ayat page its own", async ({
  page,
  isMobile,
}) => {
  test.skip(!isMobile, "wide windows load Skia for the ayat beside the dial, as the ayat page does");
  const listen = await firstLoad(page, "/ar");
  // 3.1 MB on 10 December 2026: the first script (the app and the catalog of 55 reciters) and the fonts.
  expect(listen.bytes).toBeLessThan(3.4e6);
  expect(listen.texts).toEqual([1]);
  const ayat = await firstLoad(await page.context().newPage(), "/ar/alafasy/al-baqarah");
  expect(ayat.texts.filter((surah) => surah !== 1)).toEqual([2]);
});
