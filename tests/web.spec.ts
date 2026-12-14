import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { AUDIO_BASE } from "../apps/app/src/player/config.ts";

// What a listener does on the web, in both languages. Nothing here waits for
// sound: a page nobody has touched may not play, and the checks don't need it.

// Kept off the audio server, so every check runs on the bundled catalog and in
// silence, whatever the bucket holds; a check that needs audio routes its own.
test.beforeEach(({ page }) => page.route(`${AUDIO_BASE}/**`, (route) => route.abort()));

/** Opens `path` once the page rendered ahead of time has come alive, so a tap isn't lost. */
async function open(page: Page, path: string) {
  await page.goto(path);
  await page.locator('[data-hydrated="true"]').waitFor();
}

/** The dial: one slider for screen readers and the keyboard, whose rows are for the mouse and fingers. */
const dial = (page: Page) => page.getByRole("slider", { name: /^(Surahs|السور)$/ });
/** The dial's scrolling list of rows. */
const rows = (page: Page) => dial(page).locator("div").first();
/** Surah `name`'s row on the dial, as a mouse clicks it. */
const row = (page: Page, name: string) => dial(page).getByText(name, { exact: true });

/** Waits until the dial has glided to where a tap sent it: a tap on the lit surah opens it only there. */
async function still(page: Page) {
  await rows(page).evaluate(async (list) => {
    for (let last = -1, same = 0; same < 10; last = list.scrollTop) {
      await new Promise(requestAnimationFrame);
      same = list.scrollTop === last ? same + 1 : 0;
    }
  });
}

const ring = (page: Page) => page.getByText(/^(الآية|Ayah|البسملة|Basmala)/).last();

/** Checks the player holds `surah`, as the dial says it to a screen reader: at a surah's start the ring says only "Basmala". */
const inHand = (page: Page, surah: string) =>
  expect(dial(page)).toHaveAttribute("aria-valuetext", new RegExp(`^${surah}, Surah \\d+, (playing|paused)`));

/** A listener who left off at `ayah` of a surah, in a reciter's voice: they followed its link (`/en/<reciter>/<surah>/<ayah>`). */
async function leftOff(page: Page, path: string, ayah: number) {
  await open(page, path);
  await expect(ring(page)).toHaveText(new RegExp(`^Ayah ${ayah} of`));
}

/** The browser's media keys and lock screen, which call the handlers the page gives the Media Session: the next track. */
async function mediaKeys(page: Page): Promise<{ next(): Promise<void> }> {
  await page.addInitScript(() => {
    const handlers: Record<string, () => void> = {};
    Object.assign(window, { media: handlers });
    const set = navigator.mediaSession.setActionHandler.bind(navigator.mediaSession);
    navigator.mediaSession.setActionHandler = (action, handler) => {
      handlers[action] = handler as () => void;
      set(action, handler);
    };
  });
  return { next: () => page.evaluate(() => (window as unknown as { media: Record<string, () => void> }).media.nexttrack!()) };
}

test("opens on the last surah, and a tap on another surah takes the dial there", async ({ page }) => {
  await leftOff(page, "/en/alafasy/al-kahf/45", 45);
  await open(page, "/en");
  await expect(ring(page)).toHaveText("Ayah 45 of 110");
  await expect(page.getByRole("button", { name: "Play" })).toBeVisible();
  await row(page, "Maryam").click();
  await inHand(page, "Maryam");
});

test("the dial is one control to screen readers and the keyboard, which turn it a surah at a time and play the one in the middle", async ({
  page,
}) => {
  await open(page, "/ar");
  await expect(dial(page)).toHaveAttribute("aria-valuetext", "الفاتحة، السورة ١، متوقّفة مؤقتًا");
  await open(page, "/en");
  await dial(page).focus();
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("ArrowDown");
  await expect(dial(page)).toHaveAttribute("aria-valuetext", "Ali 'Imran, Surah 3");
  // It stays where the keys left it, past the four seconds after which a finger's turn goes back.
  await page.waitForTimeout(6000);
  await expect(dial(page)).toHaveAttribute("aria-valuetext", "Ali 'Imran, Surah 3");
  await page.keyboard.press("Enter");
  await expect(dial(page)).toHaveAttribute("aria-valuetext", "Ali 'Imran, Surah 3, paused");
  // Its 114 rows aren't in the way: the next stop is the ring.
  await page.keyboard.press("Tab");
  await expect(page.getByRole("button", { name: "Play" })).toBeFocused();
});

test.describe("with Reduce Motion", () => {
  test.use({ reducedMotion: "reduce" });

  test("the dial goes back to the playing surah at once", async ({ page }) => {
    await open(page, "/en");
    await rows(page).hover();
    await page.mouse.wheel(0, 500);
    // The dial waits four seconds once it stops, then goes back: every offset it shows on the way.
    const offsets = await rows(page).evaluate(async (list) => {
      const seen: number[] = [];
      const start = performance.now();
      while (performance.now() - start < 7000) {
        if (seen.at(-1) !== list.scrollTop) seen.push(list.scrollTop);
        await new Promise(requestAnimationFrame);
      }
      return seen;
    });
    // From the furthest the wheel took it, it goes back at once: at most one offset between.
    const furthest = offsets.indexOf(Math.max(...offsets));
    expect(offsets[furthest]).toBeGreaterThan(0);
    expect(offsets.at(-1)).toBe(0);
    expect(offsets.slice(furthest + 1).filter((y) => y > 0).length).toBeLessThanOrEqual(1);
  });
});

test("the playing surah opens its ayat, which the back arrow closes", async ({ page, isMobile }) => {
  test.skip(!isMobile, "wide windows always show the ayat beside the dial");
  await leftOff(page, "/en/alafasy/al-fatihah", 1);
  await open(page, "/ar");
  await row(page, "الفاتحة").click();
  await expect(page).toHaveURL(/\/ar\/alafasy\/al-fatihah$/);
  await expect(page.getByRole("button", { name: /^الآية ٧:/ })).toBeAttached();
  await page.getByRole("button", { name: "رجوع" }).click();
  await expect(page).toHaveURL(/\/ar$/);
});

test("the ayat take the focus to the ayah being recited, and the back arrow gives it back to the dial", async ({ page, isMobile }) => {
  test.skip(!isMobile, "wide windows show the ayat beside the dial");
  await leftOff(page, "/en/alafasy/al-kahf/10", 10);
  await open(page, "/en");
  await dial(page).focus();
  await page.keyboard.press("Enter");
  const lit = page.getByRole("button", { name: /^Ayah 10:/ });
  await expect(lit).toBeFocused();
  await expect(lit).toHaveAttribute("aria-current", "true");
  await expect(page.getByRole("button", { name: /^Ayah 11:/ })).toHaveAttribute("aria-current", "false");
  await page.getByRole("button", { name: "Back" }).click();
  await expect(dial(page)).toBeFocused();
});

test("on a wide screen another surah from a link's page starts at its own place, not the link's ayah", async ({ page, isMobile }) => {
  test.skip(isMobile, "phones cover the dial with the ayat");
  await open(page, "/en/alafasy/al-baqarah/200");
  await row(page, "Ali 'Imran").click();
  await expect(page).toHaveURL(/\/en\/alafasy\/ali-imran$/);
  await page.waitForTimeout(1000);
  // Before Alafasy's basmala, which starts 133 ms in.
  await expect(ring(page)).toHaveText("Basmala");
});

test("a link to a reciter the catalog lacks opens the surah, and the address follows from there", async ({ page, isMobile }) => {
  test.skip(isMobile, "phones cover the dial with the ayat");
  await open(page, "/en/nobody/al-kahf");
  await inHand(page, "Al-Kahf");
  await row(page, "Maryam").click();
  await expect(page).toHaveURL(/\/en\/muaiqly\/maryam$/);
});

test("on a wide screen the lit surah gives its address once, and Back leaves it", async ({ page, isMobile }) => {
  test.skip(isMobile, "phones open the ayat over the dial");
  await open(page, "/en");
  const lit = row(page, "Al-Fatihah");
  await lit.click();
  await expect(page).toHaveURL(/\/en\/muaiqly\/al-fatihah$/);
  await lit.click();
  await page.goBack();
  await expect(page).toHaveURL(/\/en$/);
});

test("going forward to a surah's ayat opens that surah, though another played since", async ({ page, isMobile }) => {
  test.skip(!isMobile, "wide windows always show the ayat beside the dial");
  await open(page, "/en");
  const kahf = row(page, "Al-Kahf");
  await kahf.click();
  await still(page);
  await kahf.click();
  await expect(page).toHaveURL(/\/al-kahf$/);
  await page.getByRole("button", { name: "Back" }).click();
  await expect(page).toHaveURL(/\/en$/);
  await row(page, "Maryam").click();
  await inHand(page, "Maryam");
  await page.goForward();
  await expect(page).toHaveURL(/\/al-kahf$/);
  // The ayat cover the dial; their title names the surah in hand.
  await expect(page.getByRole("heading", { name: /^Al-Kahf, / })).toBeVisible();
});

test("a shared link opens the surah, in that voice, at that ayah, paused", async ({ page }) => {
  await leftOff(page, "/en/muaiqly/al-baqarah/250", 250);
  await open(page, "/en/alafasy/al-kahf/10");
  await expect(ring(page)).toHaveText("Ayah 10 of 110");
  await expect(page.getByRole("button", { name: "Play" })).toBeVisible();
  await expect(page.getByText("Mishary Alafasy", { exact: true }).first()).toBeVisible();
  await expect(page).toHaveTitle("Al-Kahf · Mishary Alafasy · Bisawt");
});

test("before the recitation reaches an ayah, the ring says what the ayat page lights, to screen readers too", async ({ page }) => {
  // A link opens Al-Kahf at its start, before Alafasy's basmala, which starts 85 ms in.
  await open(page, "/en/alafasy/al-kahf");
  await expect(ring(page)).toHaveText("Basmala");
  await expect(page.getByRole("button", { name: "Play" })).toHaveAccessibleDescription(/^Basmala /);
  await expect(page.getByRole("button", { name: /^بِسْمِ/ })).toHaveAttribute("aria-current", "true");
  // Al-Banna starts Al-Baqarah with no basmala: the page lights ayah 1, and the ring says so.
  await open(page, "/ar/banna/al-baqarah");
  await expect(ring(page)).toHaveText("الآية ١ من ٢٨٦");
  await expect(page.getByRole("button", { name: "تشغيل" })).toHaveAccessibleDescription(/^الآية ١ من ٢٨٦ /);
  await expect(page.getByRole("button", { name: /^الآية ١:/ })).toHaveAttribute("aria-current", "true");
});

test("a link's ayah leaves the address once opened, so a reload resumes where the listener got to", async ({ page }) => {
  await open(page, "/en/alafasy/al-kahf/10");
  await expect(page).toHaveURL(/\/en\/alafasy\/al-kahf$/);
  // Played from ayah 20, or stopped there if the browser won't play: either way past the link's ayah.
  await page.getByRole("button", { name: /^Ayah 20:/ }).click();
  await expect(ring(page)).toHaveText(/^Ayah [2-9]\d of 110$/);
  await page.reload();
  await page.locator('[data-hydrated="true"]').waitFor();
  await expect(ring(page)).toHaveText(/^Ayah [2-9]\d of 110$/);
});

test("the address follows the surah the media keys move to, also from About", async ({ page, isMobile }) => {
  test.skip(!isMobile, "the same on wide windows, whose ⋯ is the listen page's");
  const { next } = await mediaKeys(page);
  await open(page, "/en/alafasy/al-kahf");
  await next();
  await expect(page).toHaveURL(/\/en\/alafasy\/maryam$/);
  const about = async () => {
    await page.getByRole("button", { name: "More" }).last().click();
    await page.getByRole("button", { name: "About Bisawt" }).click();
    await expect(page).toHaveTitle("About Bisawt · Bisawt");
  };
  await about();
  await page.getByRole("button", { name: "Back" }).click();
  await expect(page).toHaveTitle("Maryam · Mishary Alafasy · Bisawt");
  await about();
  await next();
  await expect(page).toHaveTitle("About Bisawt · Bisawt");
  await page.getByRole("button", { name: "Back" }).click();
  await expect(page).toHaveURL(/\/en\/alafasy\/taha$/);
  await expect(page).toHaveTitle("Taha · Mishary Alafasy · Bisawt");
});

test("where the reciter goes back, the light goes back with him, and a tap plays an ayah's first recitation", async ({ page }) => {
  // The catalog from our storage brings an imam, Maher's recording as it is but for one return: in Al-Mulk, a second
  // into ayah 25, he goes back to ayah 10, until 26.
  const { reciters } = JSON.parse(readFileSync(new URL("../packages/catalog/catalog.json", import.meta.url), "utf8"));
  const surahs = structuredClone(reciters[0].surahs);
  const mulk = surahs[66];
  mulk.again = [[10, mulk.ayat[24] + 1000]];
  const imam = { ...reciters[0], id: "imam", name: { ar: "إمام", en: "An Imam" }, surahs };
  await page.route("**/catalog.json", (route) => route.fulfill({ json: { reciters: [...reciters, imam] } }));
  // Silence as long as the file, which the browser seeks in by ranges as in the real one.
  const rate = 8000;
  const bytes = Math.ceil((mulk.duration / 1000) * rate);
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
  await page.route(`**/${mulk.file}`, (route) => {
    const [, from = "0", to = String(wav.length - 1)] = /bytes=(\d+)-(\d*)/.exec(route.request().headers()["range"] ?? "") ?? [];
    const end = Number(to || wav.length - 1);
    return route.fulfill({
      status: 206,
      contentType: "audio/wav",
      headers: { "accept-ranges": "bytes", "content-range": `bytes ${from}-${end}/${wav.length}` },
      body: wav.subarray(Number(from), end + 1),
    });
  });
  // The player's <audio> isn't on the page; the check moves its playhead as playing would, without waiting for sound.
  await page.addInitScript(() => {
    const Audio = window.Audio;
    window.Audio = function (src?: string) {
      return Object.assign(window, { player: new Audio(src) }).player;
    } as unknown as typeof Audio;
  });
  const playhead = () => page.evaluate(() => (window as unknown as { player: HTMLAudioElement }).player.currentTime);
  const seek = async (ms: number) => {
    await page.waitForFunction(() => (window as unknown as { player?: HTMLAudioElement }).player?.readyState! >= 1);
    await page.evaluate((s) => ((window as unknown as { player: HTMLAudioElement }).player.currentTime = s), ms / 1000);
  };
  const ayah = (n: number) => page.getByRole("button", { name: new RegExp(`^Ayah ${n}:`) });
  const lit = (n: number) => expect(ayah(n).locator("..")).toHaveCSS("opacity", "1");

  await open(page, "/en/imam/al-mulk/25");
  await expect(page).toHaveTitle("Al-Mulk · An Imam · Bisawt");
  await expect(ring(page)).toHaveText("Ayah 25 of 30");
  await lit(25);

  await seek(mulk.ayat[24] + 1500);
  await expect(ring(page)).toHaveText("Ayah 10 of 30");
  await lit(10);
  await expect(ayah(10)).toBeInViewport();
  await expect(ayah(25).locator("..")).not.toHaveCSS("opacity", "1");

  await seek(mulk.ayat[25] + 500);
  await expect(ring(page)).toHaveText("Ayah 26 of 30");
  await lit(26);

  await ayah(10).click();
  await expect(ring(page)).toHaveText("Ayah 10 of 30");
  expect(Math.abs((await playhead()) * 1000 - mulk.ayat[9])).toBeLessThan(3000);
});

test("the ayat are drawn justified within their column, and stay as plain text, in the same lines, where Skia can't load", async ({
  page,
}) => {
  await open(page, "/en/alafasy/al-kahf/10");
  const ayat = page.getByRole("button", { name: /^Ayah \d+:/ });
  await expect(ayat.locator("canvas").first()).toBeAttached({ timeout: 30_000 });
  // Each drawn ayah's ink across its canvas, in the screen's pixels. The canvas reaches past its ayah, as far on either
  // side, and as far above as below, within the page, so a letter or mark drawn past its line isn't cut off: how far
  // the ink stays from the canvas's edges, and from the column's.
  const drawn = await ayat.evaluateAll((all: HTMLElement[]) =>
    all.flatMap((ayah) => {
      const canvas = ayah.querySelector("canvas");
      if (!canvas) return [];
      const { width, height } = canvas;
      const alpha = canvas.getContext("2d")!.getImageData(0, 0, width, height).data;
      const inked = (x: number) => Array.from({ length: height }, (_, y) => alpha[(y * width + x) * 4 + 3]).some(Boolean);
      const inkedRow = (y: number) => Array.from({ length: width }, (_, x) => alpha[(y * width + x) * 4 + 3]).some(Boolean);
      let [left, right, top, bottom] = [0, 0, 0, 0];
      while (left < width && !inked(left)) left++;
      while (right < width && !inked(width - 1 - right)) right++;
      while (top < height && !inkedRow(top)) top++;
      while (bottom < height && !inkedRow(height - 1 - bottom)) bottom++;
      const [box, own] = [canvas.getBoundingClientRect(), ayah.getBoundingClientRect()];
      let page = ayah.parentElement!;
      while (getComputedStyle(page).overflowY !== "auto") page = page.parentElement!;
      const room = page.getBoundingClientRect();
      const bleed = Math.round(((box.width - own.width) / 2) * devicePixelRatio);
      // Each row's ink: how much, and its leftmost and rightmost, from the column's edges.
      const rows = Array.from({ length: height }, (_, y) => {
        let [ink, first, last] = [0, width, -1];
        for (let x = 0; x < width; x++) if (alpha[(y * width + x) * 4 + 3]) [ink, first, last] = [ink + 1, Math.min(first, x), x];
        return [ink, first - bleed, width - 1 - last - bleed] as const;
      });
      return [
        {
          ayah: ayah.getAttribute("aria-label")!.split(":")[0]!,
          edge: Math.min(left, right, top, bottom),
          left: left - bleed,
          right: right - bleed,
          even:
            bleed > 0 &&
            box.height > own.height &&
            Math.abs(box.left + box.right - own.left - own.right) <= 0.5 &&
            Math.abs(box.top + box.bottom - own.top - own.bottom) <= 0.5,
          within: box.left >= room.left && box.right <= room.right,
          rows,
          /** The ayah's top in the canvas's rows, and the screen's pixels to a CSS pixel. */
          top: (own.top - box.top) * devicePixelRatio,
          scale: devicePixelRatio,
        },
      ];
    }),
  );
  await page.route("**/canvaskit.wasm", (route) => route.abort());
  await page.reload();
  await page.locator('[data-hydrated="true"]').waitFor();
  await expect(page.getByRole("button", { name: /^Ayah 10:/ })).toBeVisible();
  await page.waitForTimeout(2000);
  await expect(page.getByRole("button", { name: /^Ayah 10:/ })).toBeVisible();
  await expect(page.locator("canvas")).toHaveCount(0);
  // The plain text sets each ayah in the drawing's lines, PITCH apart: whether each is justified, how far its words run
  // past the column, and where its line stands in the ayah.
  const plain: Record<string, { justified: boolean; past: number; middle: number; pitch: number }[]> = await ayat.evaluateAll(
    (all: HTMLElement[]) =>
      Object.fromEntries(
        all.map((ayah) => {
          const lines = [...ayah.querySelectorAll("div")].filter(
            (line) => !line.childElementCount && getComputedStyle(line).whiteSpace === "nowrap",
          );
          return [
            ayah.getAttribute("aria-label")!.split(":")[0]!,
            lines.map((line) => {
              const [words, box] = [document.createRange(), line.getBoundingClientRect()];
              words.selectNodeContents(line);
              return {
                justified: getComputedStyle(line).textAlign === "justify",
                past: words.getBoundingClientRect().width - box.width,
                middle: box.top + box.height / 2 - ayah.getBoundingClientRect().top,
                pitch: box.height,
              };
            }),
          ];
        }),
      ),
  );
  expect(drawn.length).toBeGreaterThan(5);
  for (const { ayah, edge, left, right, even, within, rows, top, scale } of drawn) {
    const lines = plain[ayah]!;
    expect([even, within], ayah).toEqual([true, true]);
    // No ink reaches the canvas's edges, where it would be cut off.
    expect(edge, ayah).toBeGreaterThanOrEqual(1);
    // Justified, the ink runs from edge to edge of the column, or past; an ayah of one shorter line is centred in it.
    if (lines.some((line) => line.justified)) expect(Math.max(left, right), ayah).toBeLessThanOrEqual(1);
    else if (lines.length === 1) expect(Math.abs(left - right), ayah).toBeLessThanOrEqual(4);
    // And each line is drawn, as set: in the middle half of its pitch, where no other line's letters or marks reach, it
    // has ink, from edge to edge of the column, to within a quarter of its pitch (a line's ends curve and dip), if
    // justified, and centred if not.
    for (const [n, { justified, middle, pitch }] of lines.entries()) {
      const at = (y: number) => Math.round(top + y * scale);
      const inked = rows.slice(at(middle - pitch / 4), at(middle + pitch / 4)).filter(([ink]) => ink > 0);
      const [from, to] = [Math.min(...inked.map(([, l]) => l)), Math.min(...inked.map(([, , r]) => r))];
      const line = `${ayah}, line ${n + 1}`;
      expect(inked.length, line).toBeGreaterThan(0);
      if (justified) expect(Math.max(from, to), line).toBeLessThanOrEqual((pitch / 4) * scale);
      else expect(Math.abs(from - to), line).toBeLessThanOrEqual(6);
    }
  }
  // Skia cuts a line wider than the column off at the canvas's edges, where its ink looks like a justified line's; the
  // plain text, in the same lines at the same size, runs past the column instead, where it can be measured.
  for (const [ayah, lines] of Object.entries(plain))
    for (const [n, line] of lines.entries()) expect(line.past, `${ayah}, line ${n + 1}`).toBeLessThanOrEqual(0.5);
});

test("each drawn ayah is painted at its own size in the screen's pixels, a one-line ayah too", async ({ page }) => {
  await open(page, "/en/alafasy/al-ikhlas");
  const drawn = page.getByRole("button", { name: /^Ayah \d:/ }).locator("canvas");
  await expect(drawn).toHaveCount(4, { timeout: 30_000 });
  const sizes = await drawn.evaluateAll((canvases: HTMLCanvasElement[]) =>
    canvases.map((canvas) => {
      const box = canvas.getBoundingClientRect();
      return { painted: [canvas.width, canvas.height], box: [box.width, box.height].map((px) => Math.round(px * devicePixelRatio)) };
    }),
  );
  for (const { painted, box } of sizes) expect(painted).toEqual(box);
});

test("a surah whose text didn't load is drawn once it has", async ({ page }) => {
  const media = await mediaKeys(page);
  await open(page, "/en/alafasy/al-kahf/10");
  await expect(page.getByRole("button", { name: /^Ayah 10:/ }).locator("canvas")).toBeAttached({ timeout: 30_000 });
  // The connection drops as the ayat ask for the next surah's text, and is back when they ask again: from the
  // dev server, or the release.
  let dropped = false;
  await page.route(/\/(text\/019\.bundle|web\/019-[0-9a-f]{32}\.js)/, (route) =>
    dropped ? route.continue() : ((dropped = true), route.abort()),
  );
  await media.next();
  await expect(page.getByRole("button", { name: /^Ayah 1:/ }).locator("canvas")).toBeAttached({ timeout: 30_000 });
  expect(dropped).toBe(true);
});

test("an ayah reached by the keyboard is drawn where it scrolls to", async ({ page }) => {
  await open(page, "/en/alafasy/al-baqarah/50");
  // Set and drawn, the lit ayah in view.
  await expect(page.getByRole("button", { name: /^Ayah 50:/ }).locator("canvas")).toBeInViewport({ timeout: 30_000 });
  const far = page.getByRole("button", { name: /^Ayah 120:/ });
  await far.focus();
  await expect(far.locator("canvas")).toBeAttached();
  await expect(far).toBeInViewport();
});

test("the ayat in view are drawn after the window changes width while the page is browsed", async ({ page, isMobile }) => {
  test.skip(!isMobile, "a wide window's column is already at its widest");
  await open(page, "/en/alafasy/al-baqarah/100");
  await expect(page.getByRole("button", { name: /^Ayah 100:/ }).locator("canvas")).toBeInViewport({ timeout: 30_000 });
  await page.mouse.move(195, 420);
  await page.mouse.wheel(0, 200);
  await page.setViewportSize({ width: 430, height: 844 });
  // Wider, the ayat above are shorter, so later ones come into view where the page stands; before it goes back to the recitation.
  const inView = page.getByRole("button", { name: /^Ayah 10[6-9]:/ });
  await expect(inView.first()).toBeInViewport();
  for (const ayah of await inView.all()) if (await ayah.isVisible()) await expect(ayah.locator("canvas")).toBeAttached({ timeout: 3_000 });
});

test("search finds a surah by any spelling, and Return plays the top one", async ({ page }) => {
  await leftOff(page, "/en/alafasy/al-fatihah", 1);
  await open(page, "/en");
  await page.getByRole("button", { name: "Search" }).click();
  const field = page.getByPlaceholder("A surah or a reciter");
  await field.fill("yaseen");
  await expect(page.getByText("36 · Mishary Alafasy")).toBeVisible();
  await field.press("Enter");
  await inHand(page, "Ya-Sin");
});

test("search tells a reciter's two recordings apart", async ({ page }) => {
  await open(page, "/en");
  await page.getByRole("button", { name: "Search" }).click();
  await page.getByPlaceholder("A surah or a reciter").fill("Husary");
  await expect(page.getByRole("button", { name: /^Mahmoud Khalil Al-Husary, Murattal, / })).toBeVisible();
  await expect(page.getByRole("button", { name: /^Mahmoud Khalil Al-Husary, Mujawwad, / })).toBeVisible();
});

test("a sleep timer counts from when it is set", async ({ page }) => {
  await page.clock.install({ time: new Date("2026-12-09T10:00:00Z") });
  await open(page, "/en");
  await page.clock.pauseAt(new Date("2026-12-09T10:01:00Z"));
  await page.getByRole("button", { name: "More" }).first().click();
  await page.clock.runFor(30_000);
  await page.getByRole("button", { name: "15 min" }).click();
  await expect(page.getByText(/^Stops in/)).toHaveText("Stops in 15:00");
});

test("a browser that refuses the page its storage plays on without it", async ({ page }) => {
  await page.addInitScript(() =>
    Object.defineProperty(window, "localStorage", {
      get() {
        throw new DOMException("The page may not keep anything", "SecurityError");
      },
    }),
  );
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await open(page, "/en");
  await page.getByRole("button", { name: "More" }).first().click();
  await page.getByRole("button", { name: "15 min" }).click();
  await expect(page.getByText(/^Stops in/)).toBeVisible();
  expect(errors).toEqual([]);
});

test("only the top bar in view can be reached, and the dial only when it shows", async ({ page, isMobile }) => {
  test.skip(!isMobile, "wide windows show the dial and the ayat together");
  await open(page, "/en/alafasy/al-kahf");
  await expect(page.getByRole("button", { name: "Back" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Search" })).toHaveCount(0);
  await expect(dial(page)).toHaveCount(0);
  await page.keyboard.press("Tab");
  await expect(page.getByRole("button", { name: "Back" })).toBeFocused();
});

test("a sheet takes the focus as it opens, hides the page under it, and gives the focus back to its button", async ({ page }) => {
  await open(page, "/en");
  const more = page.getByRole("button", { name: "More" });
  await more.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("dialog", { name: "More" })).toBeFocused();
  await expect(dial(page)).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Play" })).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(more).toBeFocused();
  await expect(page.getByRole("button", { name: "Play" })).toBeVisible();
  await page.getByRole("button", { name: /^Choose the reciter/ }).click();
  await expect(page.getByRole("dialog", { name: "Choose the reciter" })).toBeFocused();
  await page.getByRole("button", { name: /^Mishary Alafasy/ }).click();
  await expect(page.getByRole("button", { name: /^Choose the reciter: Mishary Alafasy/ })).toBeFocused();
});

test("screen readers get each control's name and state in Arabic, and hear what a tap changed out of sight", async ({ page }) => {
  await leftOff(page, "/en/alafasy/al-baqarah/250", 250);
  await open(page, "/ar");
  await expect(page.getByRole("button", { name: "اختر القارئ: مشاري العفاسي، مرتّل" })).toBeVisible();
  await expect(page.getByRole("button", { name: "تشغيل" })).toHaveAccessibleDescription(/^الآية ٢٥٠ من ٢٨٦ · /);

  await page.getByRole("button", { name: "المزيد" }).click();
  await expect(page.getByRole("button", { name: "السماء" })).toHaveAttribute("aria-current", "true");
  await expect(page.getByRole("button", { name: "داكن" })).toHaveAttribute("aria-current", "false");
  await page.getByRole("button", { name: "ربع ساعة" }).click();
  await expect(page.getByText(/^تتوقف التلاوة بعد/)).toBeFocused();
  await page.getByRole("button", { name: "إلغاء" }).click();
  await expect(page.getByRole("button", { name: "آخر السورة" })).toBeFocused();
  await page.keyboard.press("Escape");

  await page.getByRole("button", { name: /^اختر القارئ/ }).click();
  await expect(page.getByRole("button", { name: "مشاري العفاسي، مرتّل" })).toHaveAttribute("aria-current", "true");
  await page.getByRole("button", { name: "أضف إلى المفضّلة: مشاري العفاسي" }).click();
  const said = page.locator('[aria-live="polite"]');
  await expect(said).toHaveText("أُضيف إلى المفضّلة");
  await page.keyboard.press("Escape");

  await page.getByRole("button", { name: "بحث" }).click();
  await page.getByRole("textbox").fill("يس");
  await expect(page.getByRole("button", { name: "يس، السورة ٣٦، بصوت مشاري العفاسي" })).toBeVisible();
  await page.getByRole("textbox").fill("zzzzqx");
  await expect(said).toHaveText("لا سورة ولا قارئ بهذا الاسم");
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
  await leftOff(page, "/en/alafasy/al-baqarah/250", 250);
  await open(page, "/ar");
  await page.getByRole("button", { name: "المزيد" }).first().click();
  await expect(page.getByText("البقرة · من الآية ٢٥٠ · بصوت مشاري العفاسي")).toBeVisible();
  await page.getByRole("button", { name: "داكن" }).click();
  // Dark's ground, which stays the next time, and the top of it for the browser's bar.
  await expect(page.locator("body")).toHaveCSS("background-color", "rgb(17, 23, 35)");
  await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute("content", "#0b0f17");
  await page.getByRole("button", { name: "ربع ساعة" }).click();
  await expect(page.getByText(/^تتوقف التلاوة بعد/)).toBeVisible();
  await page.getByRole("button", { name: "إلغاء" }).click();
  await expect(page.getByRole("button", { name: "آخر السورة" })).toBeVisible();
  await open(page, "/ar");
  await expect(page.locator("body")).toHaveCSS("background-color", "rgb(17, 23, 35)");
});

test("the ⋯ sheet scrolls in a short window, so every sleep choice can be reached", async ({ page }) => {
  await page.setViewportSize({ width: 568, height: 320 });
  await open(page, "/en");
  await page.getByRole("button", { name: "More" }).first().click();
  const dialog = page.getByRole("dialog");
  // Risen, it takes the focus.
  await expect(dialog).toBeFocused();
  for (const name of ["End of surah", "15 min", "30 min", "1 hour"]) {
    await expect(dialog.getByRole("button", { name, exact: true })).toBeInViewport();
  }
  const about = dialog.getByRole("button", { name: "About Bisawt" });
  await about.scrollIntoViewIfNeeded();
  await expect(about).toBeInViewport();
});

test("Arabic is the language until another is chosen in the ⋯ sheet, which changes it in place and keeps it", async ({ page }) => {
  // Whatever language the browser asks for.
  await page.setExtraHTTPHeaders({ "Accept-Language": "en-US,en;q=0.9" });
  await open(page, "/");
  await expect(page).toHaveURL(/\/ar$/);
  await leftOff(page, "/en/alafasy/al-kahf/10", 10);
  await page.getByRole("button", { name: "More" }).last().click();
  await expect(page.getByRole("button", { name: "English" })).toHaveAttribute("aria-current", "true");
  await page.getByRole("button", { name: "العربية" }).click();
  // The same page, still open under the sheet, which stays open in Arabic.
  await expect(page).toHaveURL(/\/ar\/alafasy\/al-kahf$/);
  await expect(page.locator("html")).toHaveAttribute("lang", "ar");
  await expect(page.getByRole("button", { name: "العربية" })).toHaveAttribute("aria-current", "true");
  await expect(page.getByText("الكهف · من الآية ١٠ · بصوت مشاري العفاسي")).toBeVisible();
  await page.getByRole("button", { name: "English" }).click();
  await expect(page).toHaveURL(/\/en\/alafasy\/al-kahf$/);
  await open(page, "/");
  await expect(page).toHaveURL(/\/en$/);
});

test("Share hands the browser the link once, and a share put away copies nothing", async ({ page }) => {
  await page.addInitScript(() => {
    const shared: ShareData[] = [];
    const copied: string[] = [];
    Object.assign(window, { shared, copied });
    navigator.share = async (data) => {
      shared.push(data!);
      throw new DOMException("put away", "AbortError");
    };
    // Defined, as a page served over plain http on another machine has no clipboard to share with.
    Object.defineProperty(navigator, "clipboard", { value: { writeText: async (text: string) => void copied.push(text) } });
  });
  await leftOff(page, "/en/alafasy/al-kahf/10", 10);
  await open(page, "/en");
  await page.getByRole("button", { name: "More" }).first().click();
  await page.getByRole("button", { name: /^Share/ }).click();
  // By the next frame the share has been put away, and anything it would copy has been.
  const { shared, copied } = await page.evaluate(async () => {
    await new Promise(requestAnimationFrame);
    const { shared, copied } = window as unknown as { shared: ShareData[]; copied: string[] };
    return { shared, copied };
  });
  expect(shared).toEqual([
    { text: "Al-Kahf · from ayah 10 · Mishary Alafasy", url: "https://bisawt.ieasybooks.com/en/alafasy/al-kahf/10" },
  ]);
  expect(copied).toEqual([]);
});

test("each text page links to the other three, and to them from its text", async ({ page }) => {
  await open(page, "/en/about");
  await expect(page.getByRole("heading", { name: "About Bisawt" })).toBeVisible();
  for (const [name, path] of [
    ["Contact & support", "/en/support"],
    ["Privacy policy", "/en/privacy"],
    ["Terms of use", "/en/terms"],
  ])
    await expect(page.getByRole("link", { name, exact: true })).toHaveAttribute("href", path!);
  await page.getByRole("link", { name: "Contact & support" }).click();
  await expect(page).toHaveURL(/\/en\/support$/);
  await expect(page.getByText("easybooksdev@gmail.com").first()).toBeVisible();
  await page.getByRole("link", { name: "the privacy policy" }).click();
  await expect(page).toHaveURL(/\/en\/privacy$/);
});
