import { expect, test, type Page } from "@playwright/test";

// What a listener does on the web, in both languages. Nothing here waits for
// sound: a page nobody has touched may not play, and the checks don't need it.

/** The player as a returning listener left it. */
async function resume(page: Page, state: { reciter: string; surah: number; places?: Record<number, number> }) {
  await page.addInitScript((saved) => localStorage.setItem("bisawt.player", saved), JSON.stringify({ places: {}, ...state }));
}

/** Opens `path` once the page rendered ahead of time has come alive, so a tap isn't lost. */
async function open(page: Page, path: string) {
  await page.goto(path);
  await page.locator('[data-hydrated="true"]').waitFor();
}

const ring = (page: Page) => page.getByText(/^(الآية|Ayah|البسملة|Basmala)/).last();

test("opens on the last surah, and a tap on another surah takes the dial there", async ({ page }) => {
  await resume(page, { reciter: "alafasy", surah: 18, places: { 18: 45 } });
  await open(page, "/en");
  await expect(ring(page)).toHaveText("Ayah 45 of 110");
  await expect(page.getByRole("button", { name: "Play" })).toBeVisible();
  await page.getByRole("button", { name: "Maryam, Surah 19" }).click();
  await expect(ring(page)).toContainText("of 98");
});

test("the playing surah opens its ayat, which the chevron closes", async ({ page, isMobile }) => {
  test.skip(!isMobile, "wide windows always show the ayat beside the dial");
  await resume(page, { reciter: "alafasy", surah: 1 });
  await open(page, "/ar");
  await page.getByRole("button", { name: "الفاتحة، السورة ١" }).click();
  await expect(page).toHaveURL(/\/ar\/alafasy\/al-fatihah$/);
  await expect(page.getByRole("button", { name: /^الآية ٧:/ })).toBeAttached();
  await page.getByRole("button", { name: "رجوع" }).click();
  await expect(page).toHaveURL(/\/ar$/);
});

test("a shared link opens the surah, in that voice, at that ayah, paused", async ({ page }) => {
  await resume(page, { reciter: "muaiqly", surah: 2, places: { 2: 250 } });
  await open(page, "/en/alafasy/al-kahf/10");
  await expect(ring(page)).toHaveText("Ayah 10 of 110");
  await expect(page.getByRole("button", { name: "Play" })).toBeVisible();
  await expect(page.getByRole("button", { name: /Mishary Alafasy/ }).first()).toBeVisible();
  await expect(page).toHaveTitle("Al-Kahf · Mishary Alafasy · Bisawt");
});

test("search finds a surah by any spelling, and Return plays the top one", async ({ page }) => {
  await resume(page, { reciter: "alafasy", surah: 1 });
  await open(page, "/en");
  await page.getByRole("button", { name: "Search" }).click();
  const field = page.getByPlaceholder("A surah or a reciter");
  await field.fill("yaseen");
  await expect(page.getByText("36 · Mishary Alafasy")).toBeVisible();
  await field.press("Enter");
  await expect(ring(page)).toContainText("of 83");
});

test("Escape puts search away, even from its field", async ({ page }) => {
  await open(page, "/en");
  await page.getByRole("button", { name: "Search" }).click();
  const field = page.getByPlaceholder("A surah or a reciter");
  await expect(field).toBeFocused();
  await field.press("Escape");
  await expect(field).toHaveCount(0);
});

test("the ⋯ sheet sets the theme and the sleep timer, and shows what Share sends", async ({ page }) => {
  await resume(page, { reciter: "alafasy", surah: 2, places: { 2: 250 } });
  await open(page, "/ar");
  await page.getByRole("button", { name: "المزيد" }).first().click();
  await expect(page.getByText("البقرة · من الآية ٢٥٠ · بصوت مشاري العفاسي")).toBeVisible();
  await page.getByRole("button", { name: "داكن" }).click();
  expect(await page.evaluate(() => localStorage.getItem("bisawt.theme"))).toBe("dark");
  await page.getByRole("button", { name: "ربع ساعة" }).click();
  await expect(page.getByText(/^تتوقف التلاوة بعد/)).toBeVisible();
  await page.getByRole("button", { name: "إلغاء" }).click();
  await expect(page.getByRole("button", { name: "آخر السورة" })).toBeVisible();
});

test("each text page links to the other three", async ({ page }) => {
  await open(page, "/en/about");
  await expect(page.getByRole("heading", { name: "About Bisawt" })).toBeVisible();
  await page.getByRole("link", { name: "Privacy policy" }).click();
  await expect(page).toHaveURL(/\/en\/privacy$/);
  await expect(page.getByText("easybooksdev@gmail.com").first()).toBeVisible();
});
