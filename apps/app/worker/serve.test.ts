import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { serve, withHead } from "./serve";
import { DOCUMENT_START, WORKER_DIR, type Site } from "./site";

const site: Site = {
  reciters: [{ id: "alafasy", name: { ar: "مشاري العفاسي", en: "Mishary Alafasy" }, style: "murattal" }],
  scripts: ["sha256-abc="],
  audio: "https://audio.example",
  stores: [],
};
const page = (name: string) => `${DOCUMENT_START}<style></style></head><body>${name}</body></html>`;
const files: Record<string, string> = {
  "/_worker/ar/listen.html": page("ar listen"),
  "/_worker/en/listen.html": page("en listen"),
  "/_worker/ar/surah.html": page("ar surah"),
  "/_worker/en/surah.html": page("en surah"),
  "/_worker/en/about.html": page("en about"),
  "/_worker/ar/app.html": page("ar app"),
  "/_worker/en/app.html": page("en app"),
  "/_worker/ar/404.html": "ar missing",
  "/_worker/en/404.html": "en missing",
};

function worker(known: Site = site) {
  const asked: string[] = [];
  const respond = serve({
    async fetch(request) {
      const path = new URL(typeof request === "string" ? request : request.url).pathname;
      asked.push(path);
      if (path === "/_worker/site.json") return new Response(JSON.stringify(known));
      return path in files ? new Response(files[path]) : new Response(null, { status: 404 });
    },
  });
  const get = (path: string, init: RequestInit = {}) => respond(new Request(`https://bisawt.example${path}`, init));
  return { get, asked };
}

test("a page's address gets its kind's page in its language, with its head", async () => {
  const { get } = worker();
  const surah = await get("/en/alafasy/al-kahf/10");
  expect(surah.status).toBe(200);
  expect(surah.headers.get("content-type")).toBe("text/html; charset=utf-8");
  expect(surah.headers.get("cache-control")).toBe("public, max-age=0, must-revalidate");
  const html = await surah.text();
  expect(html.startsWith('<!DOCTYPE html><html lang="en" dir="ltr"><head><meta charSet="utf-8"/><title>Al-Kahf, ayah 10 · ')).toBe(true);
  expect(html).toContain("en surah");
  expect(await (await get("/ar")).text()).toContain('<html lang="ar" dir="rtl">');
  expect(await (await get("/en/about")).text()).toContain("<title>About Bisawt · Bisawt</title>");
});

test("a reciter the build doesn't list yet gets the surah's page, kept out of search", async () => {
  const { get } = worker();
  for (const path of ["/ar/newcomer/al-kahf", "/ar/newcomer/al-kahf/10"]) {
    const response = await get(path);
    expect(response.status, path).toBe(200);
    const html = await response.text();
    expect(html, path).toContain('<html lang="ar" dir="rtl"><head><meta charSet="utf-8"/><title>الكهف · بصوت</title>');
    expect(html, path).toContain('<meta name="robots" content="noindex"/>');
    expect(html, path).toContain("ar surah");
  }
  for (const path of ["/ar/New_comer/al-kahf", "/ar/newcomer/18", "/ar/newcomer/al-kahf/111", "/ar/newcomer/al-kahf/1/2"]) {
    expect((await get(path)).status, path).toBe(404);
  }
});

test("an unknown surah or ayah is a 404 in the address's language, and any other address in the one chosen, or Arabic", async () => {
  const { get } = worker();
  for (const path of ["/ar/alafasy/al-kahaf", "/ar/alafasy/al-kahf/111", "/ar/help"]) {
    const response = await get(path, { headers: { Cookie: "lang=en" } });
    expect(response.status, path).toBe(404);
    expect(await response.text(), path).toBe("ar missing");
  }
  const other = await get("/wp-admin", { headers: { "Accept-Language": "en" } });
  expect([other.status, other.headers.get("vary"), await other.text()]).toEqual([404, "Cookie", "ar missing"]);
  expect(await (await get("/wp-admin", { headers: { Cookie: "lang=en" } })).text()).toBe("en missing");
});

test("the bare domain goes to the listen page in the language chosen, or Arabic; a moved address to its own", async () => {
  const { get } = worker();
  const home = await get("/?from=x", { headers: { "Accept-Language": "en" } });
  expect([home.status, home.headers.get("location"), home.headers.get("vary")]).toEqual([302, "/ar?from=x", "Cookie"]);
  expect((await get("/", { headers: { Cookie: "theme=dark; lang=en" } })).headers.get("location")).toBe("/en");
  const moved = await get("/en/alafasy/18/");
  expect([moved.status, moved.headers.get("location")]).toEqual([308, "/en/alafasy/18"]);
  expect((await get("/en/alafasy/18")).headers.get("location")).toBe("/en/alafasy/al-kahf");
  // A trailing slash's redirect never leaves the site.
  for (const path of ["//elsewhere.example/", "///elsewhere.example/", "/\\elsewhere.example/"]) {
    expect((await get(path)).headers.get("location"), path).toBe("/elsewhere.example");
  }
});

test("once a store lists the apps, the app page is a page kept out of search, and /app goes to it in the language chosen", async () => {
  const { get } = worker({ ...site, stores: ["googlePlay"] });
  const page = await get("/en/app");
  expect(page.status).toBe(200);
  const html = await page.text();
  expect(html).toContain("<title>The Bisawt app</title>");
  expect(html).toContain('<meta name="robots" content="noindex"/>');
  expect(html).toContain("en app");
  expect(await (await get("/ar/app")).text()).toContain("<title>تطبيق بصوت</title>");
  const share = await get("/app?from=x", { headers: { Cookie: "lang=en" } });
  expect([share.status, share.headers.get("location"), share.headers.get("vary")]).toEqual([302, "/en/app?from=x", "Cookie"]);
  expect((await get("/app")).headers.get("location")).toBe("/ar/app");
});

test("until a store lists the apps, neither the app page nor /app is there", async () => {
  const { get } = worker();
  for (const path of ["/ar/app", "/en/app", "/app"]) {
    const response = await get(path, { headers: { Cookie: "lang=en" } });
    expect(response.status, path).toBe(404);
    expect(await response.text(), path).toBe(path === "/ar/app" ? "ar missing" : "en missing");
  }
});

test("pages allow only the site's scripts, its pages' inline ones, the visit statistics' beacon, and our storage's audio", async () => {
  const { get } = worker();
  const csp = (await get("/en")).headers.get("content-security-policy")!;
  expect(csp).toContain("script-src 'self' 'wasm-unsafe-eval' https://static.cloudflareinsights.com 'sha256-abc='");
  expect(csp).toContain("media-src 'self' https://audio.example;");
  expect(csp).toContain("connect-src 'self' https://audio.example https://cloudflareinsights.com;");
  expect(csp).toContain("frame-ancestors 'none'");
  expect((await get("/nowhere")).headers.get("x-content-type-options")).toBe("nosniff");
});

test("HEAD has the page's headers without its body, and nothing else is answered", async () => {
  const { get } = worker();
  const head = await get("/en", { method: "HEAD" });
  expect(head.status).toBe(200);
  expect(await head.text()).toBe("");
  const post = await get("/en", { method: "POST" });
  expect([post.status, post.headers.get("allow")]).toEqual([405, "GET, HEAD"]);
});

test("each file is read once by a copy of the Worker", async () => {
  const { get, asked } = worker();
  await get("/en/alafasy/al-kahf");
  await get("/en/alafasy/an-nas");
  expect(asked).toEqual(["/_worker/site.json", "/_worker/en/surah.html"]);
});

test("a page is written into only as app/+html.tsx starts it", () => {
  expect(withHead(page("x"), "ar", "<title>t</title>")).toBe(
    '<!DOCTYPE html><html lang="ar" dir="rtl"><head><meta charSet="utf-8"/><title>t</title><style></style></head><body>x</body></html>',
  );
  expect(() => withHead("<html><head></head></html>", "ar", "")).toThrow("doesn't start");
});

test("Workers' static assets leave what the release keeps for the Worker to it", () => {
  const config = readFileSync(new URL("../wrangler.jsonc", import.meta.url), "utf8");
  expect(config).toMatch(new RegExp(`"run_worker_first": \\[[^\\]]*"/${WORKER_DIR}/\\*"`));
});
