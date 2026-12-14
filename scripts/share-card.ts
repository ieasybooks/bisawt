// Draws the site's card, which a shared link to any page but a surah's shows
// (Open Graph; src/pages.ts names it), one per language, into apps/app/public,
// which the web export copies. It is Google Play's feature graphic made wide
// (scripts/store-design.ts): the app's word on the dial at night, with the
// app's line under it in the interface's type, and in English the app's name
// too, as the word is Arabic. Chat apps that crop a preview to a square keep
// the word and the line.
//
// Run it after changing the word, the dial or the line, and commit what it
// writes:
//
//   bun scripts/share-card.ts
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { chromium } from "@playwright/test";
import sharp from "sharp";
import { LANGS, t, type Lang } from "../apps/app/src/i18n.ts";
import { CARD, shareCard } from "../apps/app/src/pages.ts";
import { NIGHT, picture } from "./icons.ts";
import { dial } from "./store-design.ts";

const { width: W, height: H } = CARD;
const APP = join(import.meta.dirname, "../apps/app");

/** The ayah the dial has reached and where its pointer stands, as on the feature graphic. */
const AYAH = 255;
const POINTER = 98;
/** The dial's radius: the feature graphic's, grown with the height, so the ring runs off the top and the foot. */
const RADIUS = Math.round((440 * H) / 500);
/** The word's width and how far above the middle it sits, as shares of the card's height; the line's top, in px. */
const WORD = { width: 0.78, rise: 0.07 };
const LINE = 418;

const uri = (bytes: Uint8Array | Buffer, mime: string) => `data:${mime};base64,${Buffer.from(bytes).toString("base64")}`;
const font = (file: string) => uri(readFileSync(join(APP, "node_modules/@expo-google-fonts", file)), "font/ttf");
const FACES: Record<Lang, string> = {
  ar: font("noto-kufi-arabic/500Medium/NotoKufiArabic_500Medium.ttf"),
  en: font("inter/500Medium/Inter_500Medium.ttf"),
};
const SIZES: Record<Lang, number> = { ar: 34, en: 36 };

/** The line under the word: the app's, and in English its name before it. */
const lineOf = (lang: Lang) => (lang === "ar" ? t(lang, "tagline") : `${t(lang, "appName")} · ${t(lang, "tagline")}`);

/** The card in `lang` as a page of W by H pixels, with everything inlined. */
function cardHtml(lang: Lang): string {
  const ground = uri(Buffer.from(dial(W, H, [W / 2, H / 2, RADIUS, POINTER], AYAH)), "image/svg+xml");
  const { body, dot } = NIGHT.ink;
  const word = uri(picture({ size: W, height: H, ink: { body, dot }, width: WORD.width, drop: -WORD.rise }), "image/png");
  const [r, g, b] = body;
  return `<!DOCTYPE html><html lang="${lang}" dir="${lang === "ar" ? "rtl" : "ltr"}"><head><meta charset="utf-8"><style>
@font-face { font-family: Line; src: url(${FACES[lang]}); }
html, body { margin: 0; width: ${W}px; height: ${H}px; overflow: hidden; }
body { position: relative; background: url("${ground}"); }
img { position: absolute; inset: 0; }
p { position: absolute; top: ${LINE}px; left: 0; right: 0; margin: 0; text-align: center; white-space: nowrap;
  font: ${SIZES[lang]}px/1.4 Line; color: rgba(${r}, ${g}, ${b}, 0.72); }
</style></head><body><img src="${word}" alt=""><p>${lineOf(lang)}</p></body></html>`;
}

if (import.meta.main) {
  const browser = await chromium.launch({ args: ["--font-render-hinting=none", "--force-color-profile=srgb"] });
  try {
    const page = await browser.newPage({ viewport: { width: W, height: H } });
    await page.route("**/*", (route) => route.abort());
    for (const lang of LANGS) {
      await page.setContent(cardHtml(lang));
      const fits = await page.evaluate(async () => {
        await document.querySelector("img")!.decode();
        await document.fonts.ready;
        const line = document.querySelector("p")!;
        const range = document.createRange();
        range.selectNodeContents(line);
        const box = range.getBoundingClientRect();
        return [...document.fonts].every((f) => f.status === "loaded") && box.x >= 0 && box.right <= innerWidth;
      });
      if (!fits) throw new Error(`${lang}: the line's font didn't load, or it runs off the card`);
      const png = await page.screenshot({ type: "png", animations: "disabled" });
      const file = join(APP, "public", shareCard(lang));
      mkdirSync(dirname(file), { recursive: true });
      writeFileSync(file, await sharp(png).removeAlpha().png({ compressionLevel: 9, palette: true, quality: 100, dither: 0 }).toBuffer());
    }
  } finally {
    await browser.close();
  }
  console.log(`the cards in apps/app/public/share: ${LANGS.join(", ")}`);
}
