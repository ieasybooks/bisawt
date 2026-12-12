// /ar/app and /en/app, where /app, the address to share for the apps, leads: a phone goes on to its store as the
// page loads (stores/stores.ts), and a computer, or a phone whose store we can't tell, gets the page: the stores'
// badges, and on wide windows a QR code of the page. Run against a dev server with the stores' stand-in IDs, as
// app-banner.spec.ts says; the release serves the page only once a store lists the apps (worker/serve.ts).
import { expect, test, type Page } from "@playwright/test";
import { AUDIO_BASE } from "../apps/app/src/player/config.ts";

// The stand-in IDs' addresses (stores/stores.ts).
const STORES = {
  appStore: "https://apps.apple.com/app/id1234567890",
  googlePlay: "https://play.google.com/store/apps/details?id=com.bisawt.app",
  appGallery: "https://appgallery.huawei.com/app/C123456789",
};
const STORE_HOSTS = /^https:\/\/(apps\.apple\.com|play\.google\.com|appgallery\.huawei\.com)\//;

const UA = {
  iPhone:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1",
  // An iPad's Safari asks for the desktop site, as a Mac.
  iPad: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Safari/605.1.15",
  android: "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Mobile Safari/537.36",
  huawei:
    "Mozilla/5.0 (Linux; Android 10; NOH-NX9; HMSCore 6.15.0.302) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/114.0.5735.196 HuaweiBrowser/15.0.4.312 Mobile Safari/537.36",
  harmonyNext:
    "Mozilla/5.0 (Phone; OpenHarmony 6.0; Android 10) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/132.0.0.0 Safari/537.36 ArkWeb/6.0.0.130 Mobile HuaweiBrowser/5.1.12.351",
};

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

test.setTimeout(180_000);

test.beforeAll(async ({ request }) => {
  if (!(await (await request.get("/ar/alafasy/al-kahf")).text()).includes('id="app-banner"'))
    throw new Error("the dev server offers no store: start it with EXPO_PUBLIC_BISAWT_STAND_IN_STORES=1 (stores/stores.ts)");
});

/** Answers for the stores, so a check never leaves for them, and none for the audio. */
test.beforeEach(async ({ context }) => {
  await context.route(STORE_HOSTS, (route) => route.fulfill({ contentType: "text/html", body: "<title>store</title>" }));
  await context.route(`${AUDIO_BASE}/**`, (route) => route.abort());
});

/** Opens the page and waits for the app to take it over, gathering what the browser complains of. */
async function open(page: Page, path: string) {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => m.type() === "error" && !m.text().startsWith("Failed to load resource") && errors.push(m.text()));
  await page.goto(path);
  await page.locator('[data-hydrated="true"]').waitFor({ timeout: 120_000 });
  return errors;
}

for (const [device, ua, store, touchPoints] of [
  ["an iPhone", UA.iPhone, "appStore", 5],
  ["an iPad", UA.iPad, "appStore", 5],
  ["an Android phone", UA.android, "googlePlay", 5],
  ["a Huawei phone", UA.huawei, "appGallery", 10],
] as const) {
  test.describe(`${device} goes on to its store`, () => {
    test.skip(({ isMobile }) => !isMobile, "phones");
    test.use({ userAgent: ua });

    for (const lang of ["ar", "en"] as const) {
      test(lang, async ({ page }) => {
        // A real device's count: Chromium's touch emulation reports one.
        await page.addInitScript((n) => Object.defineProperty(Navigator.prototype, "maxTouchPoints", { get: () => n }), touchPoints);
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
      await open(page, `/${lang}/app`);
      await expect(page).toHaveURL(new RegExp(`/${lang}/app$`));
      for (const store of ["appStore", "googlePlay", "appGallery"] as const)
        await expect(page.getByRole("link", { name: TEXTS[lang].badges[store], exact: true })).toHaveAttribute("href", STORES[store]);
    });
  }
});

for (const lang of ["ar", "en"] as const) {
  const x = TEXTS[lang];

  test(`a computer gets the page: the stores, and the page's QR code on wide windows (${lang})`, async ({ page }, info) => {
    const errors = await open(page, `/${lang}/app`);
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

// The Worker keeps the page out of search engines (worker/serve.test.ts, tests/hosting.spec.ts).
test("only the app page sends a phone to a store", async ({ request }) => {
  expect(await (await request.get("/en/app")).text()).toContain("location.replace");
  for (const path of ["/ar", "/en/about", "/en/alafasy/al-kahf"])
    expect(await (await request.get(path)).text(), path).not.toContain("location.replace");
});
