// How the site offers the apps on phones (stores/stores.ts, stores/AppBar.tsx): the app bar above the page in
// phones' browsers, Apple's banner in Safari on iPhones and iPads, and /ar/app and /en/app, where /app, the address
// to share for the apps, leads: a phone goes on to its store as the page loads, and a computer, or a phone whose
// store we can't tell, gets the page, with the stores' badges and on wide windows a QR code of the page. The site
// offers only stores that list the app, so these checks run against a dev server started with the stores'
// stand-in IDs (EXPO_PUBLIC_BISAWT_STAND_IN_STORES=1; playwright.config.ts starts one so); the release serves the
// app page only once a store lists the apps (worker/serve.ts).
import { expect, test, type Browser, type BrowserContext, type BrowserContextOptions, type Page } from "@playwright/test";
import { AUDIO_BASE } from "../apps/app/src/player/config.ts";

const SURAH = "/ar/alafasy/al-kahf";
// The stand-in IDs' store pages (stores/stores.ts).
const STORES = {
  appStore: "https://apps.apple.com/app/id1234567890",
  googlePlay: "https://play.google.com/store/apps/details?id=com.bisawt.app",
  appGallery: "https://appgallery.huawei.com/app/C123456789",
};
const STORE_HOSTS = /^https:\/\/(apps\.apple\.com|play\.google\.com|appgallery\.huawei\.com)\//;
const intent = (path: string) =>
  `intent://${path}#Intent;scheme=bisawt;package=com.bisawt.app;S.browser_fallback_url=${encodeURIComponent(STORES.googlePlay)};end`;

const UA = {
  android: "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Mobile Safari/537.36",
  androidFacebook:
    "Mozilla/5.0 (Linux; Android 14; SM-S921B Build/UP1A.231005.007; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/131.0.6778.135 Mobile Safari/537.36 [FB_IAB/FB4A;FBAV/490.0.0.40.109;]",
  huawei:
    "Mozilla/5.0 (Linux; Android 10; NOH-NX9; HMSCore 6.15.0.302) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/114.0.5735.196 HuaweiBrowser/15.0.4.312 Mobile Safari/537.36",
  harmonyNext:
    "Mozilla/5.0 (Phone; OpenHarmony 6.0; Android 10) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/132.0.0.0 Safari/537.36 ArkWeb/6.0.0.130 Mobile HuaweiBrowser/5.1.12.351",
  iphoneSafari:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1",
  iphoneChrome:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/142.0.7444.77 Mobile/15E148 Safari/604.1",
  // An iPad's Safari asks for the desktop site, as a Mac.
  ipad: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Safari/605.1.15",
};

test.setTimeout(180_000);

test.beforeAll(async ({ request }) => {
  const html = await (await request.get(SURAH)).text();
  if (!html.includes('id="app-banner"'))
    throw new Error("the dev server offers no store: start it with EXPO_PUBLIC_BISAWT_STAND_IN_STORES=1 (stores/stores.ts)");
});

/** The touch points a real device reports, where Chromium's touch emulation reports one. */
const touchPoints = (target: Page | BrowserContext, n: number) =>
  target.addInitScript((n) => Object.defineProperty(Navigator.prototype, "maxTouchPoints", { get: () => n }), n);

/** Waits for the app to take the page over. */
const hydrated = (page: Page) => page.locator('[data-hydrated="true"]').waitFor({ timeout: 120_000 });

test.describe("the app bar", () => {
  // Each test opens its own browser as a kind of phone, so they run once, in the phone project.
  test.skip(({ isMobile }) => !isMobile, "each test opens its own phone");

  /** A phone's browser, kept off the audio as the other checks are. */
  async function phone(browser: Browser, userAgent: string, options: BrowserContextOptions = {}, n = 5) {
    const context = await browser.newContext({
      userAgent,
      viewport: { width: 390, height: 844 },
      isMobile: true,
      hasTouch: true,
      ...options,
    });
    await touchPoints(context, n);
    await context.route(`${AUDIO_BASE}/**`, (route) => route.abort());
    return context;
  }

  const bar = (page: Page) => page.locator("#app-banner");
  const open = (page: Page) => bar(page).getByRole("link");
  const rootTop = (page: Page) => page.locator("#root").evaluate((el) => el.getBoundingClientRect().top);
  /** Keeps the test on the page when Open is pressed, after the bar has handled the press. */
  const stayHere = (page: Page) =>
    page.evaluate(() => document.querySelector("#app-banner a")!.addEventListener("click", (e) => e.preventDefault()));

  test("an Android browser gets the bar above the page, and Open goes to the app at the page the listener is on", async ({ browser }) => {
    const context = await phone(browser, UA.android);
    const page = await context.newPage();
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(`${SURAH}/10`);
    await expect(bar(page)).toBeVisible();
    await expect(bar(page)).toHaveAccessibleName("استمع في تطبيق بصوت");
    await expect(open(page)).toHaveText("فتح");
    await expect(bar(page).getByRole("button", { name: "إغلاق" })).toBeVisible();
    await expect
      .poll(() =>
        bar(page)
          .locator("img")
          .evaluate((img: HTMLImageElement) => img.naturalWidth),
      )
      .toBeGreaterThan(0);
    await expect(open(page)).toHaveAttribute("href", intent("ar/alafasy/al-kahf/10"));
    // At the top, across the window, with the page below it, all of it on screen.
    expect(await bar(page).boundingBox()).toEqual({ x: 0, y: 0, width: 390, height: 60 });
    expect(await rootTop(page)).toBe(60);
    expect(await page.locator("#root").evaluate((el) => el.getBoundingClientRect().bottom)).toBeLessThanOrEqual(844);

    // Moved to another page within the site, Open follows.
    await hydrated(page);
    await page.evaluate(() => history.pushState(null, "", "/en/muaiqly/an-nas"));
    await stayHere(page);
    await open(page).click();
    await expect(open(page)).toHaveAttribute("href", intent("en/muaiqly/an-nas"));
    expect(errors).toEqual([]);
    await context.close();
  });

  test("the bar is drawn before the app's scripts run, and stays put when the app takes over", async ({ browser }) => {
    const context = await phone(browser, UA.android);
    const page = await context.newPage();
    const held: (() => Promise<void>)[] = [];
    let holding = true;
    // The app's scripts: the export's, or the dev server's bundles.
    await page.route(/\/_expo\/static\/js\/|\.bundle\?/, (route) => (holding ? held.push(() => route.continue()) : route.continue()));
    await page.goto(SURAH, { waitUntil: "commit" });
    await page.waitForFunction(() => (document.getElementById("root")?.innerText ?? "").trim().length > 10);
    await expect(bar(page)).toBeVisible();
    await expect(open(page)).toHaveAttribute("href", intent("ar/alafasy/al-kahf"));
    expect(await rootTop(page)).toBe(60);

    holding = false;
    for (const go of held) await go();
    await hydrated(page);
    expect(await bar(page).boundingBox()).toEqual({ x: 0, y: 0, width: 390, height: 60 });
    expect(await rootTop(page)).toBe(60);
    // The page's own top bar is below it: the ⋯ at the middle of its button's taller box. (The page rendered ahead of
    // time settles its top bar once its fonts load, as it does without the app bar.)
    const more = (await page.getByRole("button", { name: "المزيد" }).boundingBox())!;
    expect(more.y + more.height / 2).toBeGreaterThan(60);
    await context.close();
  });

  test("Open pauses the surah playing on the page", async ({ browser }) => {
    const context = await phone(browser, UA.android);
    const page = await context.newPage();
    // A minute of silence for whichever recording the page plays, which the browser seeks in by ranges.
    const rate = 8000;
    const bytes = 60 * rate;
    const wav = Buffer.alloc(44 + bytes, 0x80);
    wav.write("RIFF", 0);
    wav.writeUInt32LE(36 + bytes, 4);
    wav.write("WAVEfmt ", 8);
    wav.writeUInt32LE(16, 16);
    wav.writeUInt16LE(1, 20);
    wav.writeUInt16LE(1, 22);
    wav.writeUInt32LE(rate, 24);
    wav.writeUInt32LE(rate, 28);
    wav.writeUInt16LE(1, 32);
    wav.writeUInt16LE(8, 34);
    wav.write("data", 36);
    wav.writeUInt32LE(bytes, 40);
    await page.route(`${AUDIO_BASE}/**`, (route) => {
      if (route.request().url().endsWith("catalog.json")) return route.abort();
      const [, from = "0", to = ""] = /bytes=(\d+)-(\d*)/.exec(route.request().headers()["range"] ?? "") ?? [];
      const end = Number(to || wav.length - 1);
      return route.fulfill({
        status: 206,
        contentType: "audio/wav",
        headers: { "accept-ranges": "bytes", "content-range": `bytes ${from}-${end}/${wav.length}` },
        body: wav.subarray(Number(from), end + 1),
      });
    });
    await page.goto("/en/alafasy/al-fatihah");
    await hydrated(page);
    const button = (name: string) => page.getByRole("button", { name, exact: true }).filter({ visible: true }).first();
    await button("Play").click();
    await expect(button("Pause")).toBeVisible();
    await stayHere(page);
    await open(page).click();
    await expect(button("Play")).toBeVisible();
    await context.close();
  });

  test("× hides the bar for the visit, and the page takes its room back", async ({ browser }) => {
    const context = await phone(browser, UA.android);
    const page = await context.newPage();
    await page.goto("/en/about");
    await hydrated(page);
    await bar(page).getByRole("button", { name: "Close" }).click();
    await expect(bar(page)).toBeHidden();
    expect(await rootTop(page)).toBe(0);
    // Pages moved to within the site keep it hidden; it's back on the next visit.
    await page.getByRole("link", { name: "Privacy policy" }).click();
    await expect(page).toHaveURL(/\/en\/privacy$/);
    await expect(bar(page)).toBeHidden();
    await page.reload();
    await expect(bar(page)).toBeVisible();
    await context.close();
  });

  test("the bar speaks the page's language, and takes the page's sky and ink as they change", async ({ browser }) => {
    const context = await phone(browser, UA.android);
    // The night theme, whose sky at the top is near black, under light ink.
    await context.addInitScript(() => localStorage.setItem("bisawt.theme", "dark"));
    const page = await context.newPage();
    await page.goto("/en/muaiqly/an-nas");
    await expect(bar(page)).toHaveAccessibleName("Listen in the Bisawt app");
    await expect(open(page)).toHaveText("Open");
    await expect(bar(page).getByRole("button", { name: "Close" })).toBeVisible();
    await expect(open(page)).toHaveAttribute("href", intent("en/muaiqly/an-nas"));
    await hydrated(page);
    // Dark's ground at the top (#0b0f17) and its ink (#eceae6).
    await expect.poll(() => bar(page).evaluate((el) => getComputedStyle(el).backgroundColor)).toBe("rgb(11, 15, 23)");
    expect(await bar(page).evaluate((el) => getComputedStyle(el).color)).toBe("rgb(236, 234, 230)");
    // Switched to Arabic in the ⋯ sheet, the page's language changes, and the bar's with it.
    await page.evaluate(() => (document.documentElement.lang = "ar"));
    await expect(open(page)).toHaveText("فتح");
    await context.close();
  });

  for (const [device, userAgent, store, n] of [
    ["Chrome on an iPhone", UA.iphoneChrome, STORES.appStore, 5],
    ["Facebook's browser on Android", UA.androidFacebook, STORES.googlePlay, 5],
    ["Huawei's browser", UA.huawei, STORES.appGallery, 10],
  ] as const) {
    test(`${device}'s Open goes to the store page, which opens the app when it's there`, async ({ browser }) => {
      const context = await phone(browser, userAgent, {}, n);
      const page = await context.newPage();
      await page.goto(SURAH);
      await expect(open(page)).toHaveAttribute("href", store);
      await context.close();
    });
  }

  test("Safari on an iPhone gets Apple's banner, at the page and its query, and no bar", async ({ browser }) => {
    const context = await phone(browser, UA.iphoneSafari);
    const page = await context.newPage();
    await page.goto(`${SURAH}/10?from=x`);
    await expect(page.locator('meta[name="apple-itunes-app"]')).toHaveAttribute(
      "content",
      "app-id=1234567890, app-argument=https://bisawt.ieasybooks.com/ar/alafasy/al-kahf/10?from=x",
    );
    await expect(bar(page)).toBeHidden();
    expect(await rootTop(page)).toBe(0);
    await context.close();
  });

  test("computers, HarmonyOS NEXT and an installed web app get no bar", async ({ browser }) => {
    const computer = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    await computer.route(`${AUDIO_BASE}/**`, (route) => route.abort());
    const harmony = await phone(browser, UA.harmonyNext, {}, 10);
    const installed = await phone(browser, UA.android);
    await installed.addInitScript(() => {
      const real = window.matchMedia.bind(window);
      window.matchMedia = (q: string) => (q === "(display-mode: standalone)" ? ({ matches: true } as MediaQueryList) : real(q));
    });
    for (const context of [computer, harmony, installed]) {
      const page = await context.newPage();
      // Nor do they load its icon.
      const icons: string[] = [];
      page.on("request", (r) => r.url().endsWith("/apple-touch-icon.png") && icons.push(r.url()));
      await page.goto(SURAH);
      await hydrated(page);
      await expect(bar(page)).toBeHidden();
      expect(await rootTop(page)).toBe(0);
      expect(icons).toEqual([]);
      await context.close();
    }
  });
});

test.describe("the app page", () => {
  /** Answers for the stores, so a check never leaves for them, and none for the audio. */
  test.beforeEach(async ({ context }) => {
    await context.route(STORE_HOSTS, (route) => route.fulfill({ contentType: "text/html", body: "<title>store</title>" }));
    await context.route(`${AUDIO_BASE}/**`, (route) => route.abort());
  });

  const TEXTS = {
    ar: {
      title: "تطبيق بصوت",
      badges: {
        appStore: "تنزيل تطبيق بصوت من App Store",
        googlePlay: "تنزيل تطبيق بصوت من Google Play",
        appGallery: "تنزيل تطبيق بصوت من HUAWEI AppGallery",
      },
      qr: "رمز الاستجابة السريعة (QR) لصفحة تطبيق بصوت",
    },
    en: {
      title: "The Bisawt app",
      badges: {
        appStore: "Download Bisawt on the App Store",
        googlePlay: "Get Bisawt on Google Play",
        appGallery: "Get Bisawt from HUAWEI AppGallery",
      },
      qr: "QR code for the Bisawt app page",
    },
  } as const;

  /** Opens the page and waits for the app to take it over, gathering what the browser complains of. */
  async function visit(page: Page, path: string) {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("console", (m) => m.type() === "error" && !m.text().startsWith("Failed to load resource") && errors.push(m.text()));
    await page.goto(path);
    await hydrated(page);
    return errors;
  }

  test("has neither the bar nor Apple's banner: it sends a phone straight to its store", async ({ request }) => {
    const html = await (await request.get("/ar/app")).text();
    expect(html).not.toContain('id="app-banner"');
    expect(html).not.toContain("apple-itunes-app");
  });

  for (const [device, ua, store, n] of [
    ["an iPhone", UA.iphoneSafari, "appStore", 5],
    ["an iPad", UA.ipad, "appStore", 5],
    ["an Android phone", UA.android, "googlePlay", 5],
    ["a Huawei phone", UA.huawei, "appGallery", 10],
  ] as const) {
    test.describe(`${device} goes on to its store`, () => {
      test.skip(({ isMobile }) => !isMobile, "phones");
      test.use({ userAgent: ua });

      for (const lang of ["ar", "en"] as const) {
        test(lang, async ({ page }) => {
          await touchPoints(page, n);
          const from = `/${lang}/about`;
          await page.goto(from);
          await page.goto(`/${lang}/app`, { waitUntil: "commit" });
          await page.waitForURL(STORES[store], { timeout: 120_000 });
          await expect(page).toHaveTitle("store");
          // In place of the page, so back leads to where the listener came from.
          await page.goBack();
          await expect(page).toHaveURL(new RegExp(`${from}$`));
        });
      }
    });
  }

  test.describe("HarmonyOS NEXT, which runs no Android apps, gets the page", () => {
    test.skip(({ isMobile }) => !isMobile, "phones");
    test.use({ userAgent: UA.harmonyNext });

    for (const lang of ["ar", "en"] as const) {
      test(lang, async ({ page }) => {
        await visit(page, `/${lang}/app`);
        await expect(page).toHaveURL(new RegExp(`/${lang}/app$`));
        for (const store of ["appStore", "googlePlay", "appGallery"] as const)
          await expect(page.getByRole("link", { name: TEXTS[lang].badges[store], exact: true })).toHaveAttribute("href", STORES[store]);
      });
    }
  });

  for (const lang of ["ar", "en"] as const) {
    const x = TEXTS[lang];

    test(`a computer gets the page: the stores, and the page's QR code on wide windows (${lang})`, async ({ page }, info) => {
      const errors = await visit(page, `/${lang}/app`);
      await expect(page).toHaveURL(new RegExp(`/${lang}/app$`));
      await expect(page).toHaveTitle(x.title);
      await expect(page.getByRole("heading", { name: x.title })).toBeVisible();
      for (const store of ["appStore", "googlePlay", "appGallery"] as const) {
        const badge = page.getByRole("link", { name: x.badges[store], exact: true });
        await expect(badge).toBeVisible();
        await expect(badge).toHaveAttribute("href", STORES[store]);
        // Each opens its store in a tab of its own.
        const [tab] = await Promise.all([page.context().waitForEvent("page"), badge.click()]);
        await tab.waitForURL(STORES[store]);
        await tab.close();
      }
      await expect(page).toHaveURL(new RegExp(`/${lang}/app$`));
      const qr = page.getByRole("img", { name: x.qr });
      // A phone has no use for a code it would scan itself.
      if (info.project.name === "phone") await expect(qr).toBeHidden();
      else await expect(qr).toBeVisible();
      expect(errors).toEqual([]);
    });
  }
});
