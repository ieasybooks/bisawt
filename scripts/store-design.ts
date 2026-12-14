// On the dial. All positions are in the final PNG's pixels. The capture and
// hardware keep their own orientation. Type and framing follow the language.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { chromium } from "@playwright/test";
import sharp from "sharp";
import type { Lang } from "../apps/app/src/i18n.ts";
import { SKIES, gradientOf, STOPS, type Sky } from "../apps/app/src/theme/sky.ts";
import { NIGHT, picture } from "./icons.ts";

const sizes = {
  iphone: { width: 1320, height: 2868 },
  ipad: { width: 2064, height: 2752 },
  android: { width: 1080, height: 1920 },
};
export type Device = keyof typeof sizes;
const { isha, maghrib, fajr } = SKIES;
const gold = "#ffd7a1";
const APP = join(import.meta.dirname, "../apps/app");
const uri = (file: string, mime: string) => `data:${mime};base64,${readFileSync(file).toString("base64")}`;
const font = (file: string) => uri(join(APP, "node_modules/@expo-google-fonts", file), "font/ttf");
const faces = {
  ar: font("noto-kufi-arabic/500Medium/NotoKufiArabic_500Medium.ttf"),
  en: font("inter/500Medium/Inter_500Medium.ttf"),
};
const paper = uri(join(APP, "assets/grain.png"), "image/png");

// Asterisks mark the words in the colour of the dot of ب. Each | is a line
// break. On iPad the title spans the page, except beside the Downloads sheet.
const downloads = "Download a|recitation and|*listen offline*";
const headlines = {
  "01-ayat": { ar: "*تضيء الآية*|وهي تُتلى", en: "Each ayah|*lights up*|as it's recited", wide: "Each ayah *lights up*|as it's recited" },
  "02-dial": {
    ar: "تتبدّل السماء|مع *أوقات الصلاة*",
    en: "The sky|changes with|*the prayer times*",
    wide: "The sky changes|with *the prayer times*",
  },
  "03-reciters": {
    ar: "*أصوات ٥٣ قارئًا،*|بين مرتّل ومجوّد",
    en: "*53 reciters,*|murattal and|mujawwad",
    wide: "*53 reciters,*|murattal and mujawwad",
  },
  "04-downloads": {
    ar: "نزّل التلاوة|واستمع *دون اتصال*",
    en: downloads,
    wide: downloads,
  },
  "05-more": {
    ar: "*مؤقّت للنوم*|لا يقطع الآية",
    en: "*A sleep timer*|that never cuts|an ayah short",
    wide: "*A sleep timer* that never|cuts an ayah short",
  },
};
export type SceneName = keyof typeof headlines;

// Screen width, its top, tilt and horizontal offset about the centre. Each
// dial is placed independently of the device so its pointer stays visible.
type Layout = {
  screen: [width: number, top: number, angle: number, shift: number];
  dial: [x: number, y: number, radius: number, pointer: number];
  title: [size: number, margin: number];
  sky?: Sky;
};

function layout(device: Device, scene: SceneName, ar: boolean): Layout {
  if (device === "ipad") {
    // The ayat and surah dial sit side by side. Bring the sheet's edge in
    // from the reading side on the list pages, keeping the favourites large.
    switch (scene) {
      case "01-ayat":
        return { screen: [1784, -796, 1.2, 0], dial: [1032, 578, 1300, 180], title: [ar ? 218 : 202, 132] };
      case "02-dial":
        return { screen: [1236, 872, -3, 0], dial: [1032, 1696, 960, 90], title: [ar ? 192 : 172, 96], sky: maghrib };
      case "03-reciters":
        return { screen: [2880, ar ? 1204 : 1120, -3, -612], dial: [896, ar ? 1890 : 1816, 1056, 0], title: [ar ? 202 : 164, 108] };
      case "04-downloads":
        return { screen: [1744, 204, -2.5, -914], dial: [552, 2176, 1264, 52], title: [ar ? 162 : 134, ar ? 184 : 308], sky: fajr };
      case "05-more":
        return { screen: [1824, -1000, -1.45, 0], dial: [924, 516, 1340, 160], title: [ar ? 218 : 166, 132], sky: fajr };
    }
  }
  if (device === "android") {
    switch (scene) {
      case "01-ayat":
        return { screen: [848, -336, 3, 10], dial: [540, 624, 736, 180], title: [ar ? 142 : 132, 80] };
      case "02-dial":
        return { screen: [608, 612, 4, 0], dial: [540, 1150, 656, -46], title: [ar ? 116 : 118, 60], sky: maghrib };
      case "03-reciters":
        return { screen: [892, ar ? 772 : 744, -3, 8], dial: [540, 1300, 748, 0], title: [ar ? 126 : 138, 72] };
      case "04-downloads":
        return { screen: [876, ar ? 822 : 768, 3.5, -8], dial: [892, ar ? 1376 : 1320, 800, -14], title: [ar ? 106 : 136, 60], sky: fajr };
      case "05-more":
        return { screen: [820, -284, -4, -12], dial: [486, 610, 782, 161], title: [ar ? 134 : 126, 68], sky: fajr };
    }
  }
  switch (scene) {
    case "01-ayat":
      return { screen: [1112, -710, 3, 20], dial: [660, 1040, 944, 180], title: [ar ? 182 : 176, ar ? 132 : 120] };
    case "02-dial":
      return { screen: [840, 820, 4, 0], dial: [660, 1736, 1012, -33], title: [ar ? 148 : 150, 104], sky: maghrib };
    case "03-reciters": {
      // The heading above the rows is taller in Arabic. End between rows.
      const top = ar ? 1072 : 1142;
      return { screen: [1100, top, -4, 20], dial: [660, top + 672, 944, 0], title: [ar ? 154 : 176, ar ? 132 : 120] };
    }
    case "04-downloads":
      return {
        screen: [1044, ar ? 1016 : 1040, 3.5, -14],
        dial: [1100, ar ? 1816 : 1840, 1112, -15],
        title: [ar ? 128 : 170, 108],
        sky: fajr,
      };
    case "05-more":
      return { screen: [1112, -852, -4, -24], dial: [568, 868, 1080, 161], title: [ar ? 180 : 162, 132], sky: fajr };
  }
}

// One tick for each ayah in Al-Baqarah. Sweep clockwise like the player's
// progress ring, then turn the whole scale so ayah 255 points at the device.
export function dial(width: number, height: number, [x, y, radius, pointer]: Layout["dial"], ayah: number, sky?: Sky) {
  const count = 286;
  const circumference = 2 * Math.PI * 944;
  const ticks = Array.from({ length: count }, (_, i) => {
    const active = i === ayah,
      played = i < ayah;
    const size = active ? 116 : i % 5 === 0 ? 80 : 44;
    return `<path transform="rotate(${(360 * i) / count})" d="M0-916v${size}" stroke="${active ? gold : played ? "#96acc8" : "#617693"}" opacity="${active ? 1 : played ? 0.74 : 0.38}" stroke-width="${active ? 8 : i % 5 === 0 ? 4 : 3}"/>`;
  }).join("");
  const fill = sky
    ? `<defs><linearGradient id="sky" x2="0" y2="1">${gradientOf(sky)
        .map((c, i) => `<stop offset="${STOPS[i]}" stop-color="${c}"/>`)
        .join("")}</linearGradient></defs>`
    : "";
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
  ${fill}
  <rect width="${width}" height="${height}" fill="${isha.m}"/>
  <g transform="translate(${x} ${y}) scale(${radius / 944})">
    <circle r="823" fill="${sky ? "url(#sky)" : isha.h}"/>
    <g transform="rotate(${pointer + (360 * (count - ayah)) / count})">
      <circle r="942" stroke="#5e7093" stroke-width="2" fill="none"/>
      <circle r="944" stroke="${gold}" stroke-width="5" fill="none" stroke-dasharray="${(circumference * ayah) / count} ${circumference}" transform="rotate(-90)"/>
      ${ticks}
    </g>
    <g transform="rotate(${pointer})"><rect x="-16" y="-960" width="32" height="32" rx="3" fill="${gold}" transform="rotate(29 0 -944)"/></g>
  </g>
 </svg>`;
}

export async function featureGraphic(ayah: number) {
  const width = 1024,
    height = 500;
  const background = dial(width, height, [512, 250, 440, 98], ayah);
  const { body, dot } = NIGHT.ink;
  const word = picture({ size: width, height, ink: { body, dot }, width: 0.96, drop: 0.02 });
  return sharp(Buffer.from(background))
    .composite([{ input: Buffer.from(word) }])
    .removeAlpha()
    .png()
    .toBuffer();
}

// Keep the metal rim, keys and camera in their physical orientation in RTL.
function frame(device: Device, [width, top, angle, offset]: Layout["screen"], sign: number, image: string) {
  const { width: w, height: h } = sizes[device];
  const tablet = device === "ipad",
    iphone = device === "iphone";
  const k = width / w,
    border = Math.round((tablet ? 82 : iphone ? 36 : 30) * k),
    radius = Math.round((tablet ? 46 : iphone ? 201 : 74) * k);
  const rim = (tablet ? 8 : 10) * k;
  const key = (right: boolean, y: number, length: number) =>
    `<div class="key" style="${right ? "right" : "left"}:-${8 * k}px;top:${y * k}px;width:${15 * k}px;height:${length * k}px"></div>`;
  const keys = iphone
    ? key(false, 460, 116) + key(false, 689, 216) + key(false, 956, 216) + key(true, 798, 350) + key(true, 2050, 268)
    : tablet
      ? key(true, 186, 92) + key(true, 306, 92)
      : key(true, 406, 148) + key(true, 662, 255);
  const metal = "#b8b6ad";
  return `<style>
 .device{direction:ltr;left:${(w - width) / 2 + sign * offset - border}px;top:${top - border}px;width:${width + 2 * border}px;height:${h * k + 2 * border}px;
 border-radius:${radius + border}px;transform:rotate(${angle * sign}deg);
 box-shadow:0 40px 84px #0003,0 10px 24px #0003,0 0 0 1.5px #0b0b0d}
 .key{background:linear-gradient(#27282c,#f4f0ea 4%,${metal} 10%,#404044 94%,#dfdfdb 98%,#121217);border-radius:6px;border:1px solid #060709}
 .rim{inset:0;box-shadow:inset 0 0 0 2px #ffffff75,inset 0 0 0 4px #0004;border-radius:inherit;
 background:conic-gradient(from 0deg,#8c8b8b 0deg,#bfbeb9 16deg,#f8f8f5 20deg,#4d4b4b 23deg,#242423 27deg,#f9f8f5 29deg,${metal} 35deg,#555356 80deg,${metal} 138deg,#e7e6de 150deg,#242223 157deg,#f6f5ec 164deg,#585857 175deg,#ababaa 193deg,#fefefc 200deg,#4b4948 202deg,#363634 207deg,#f4f1e5 210deg,${metal} 215deg,#454549 265deg,${metal} 317deg,#f9f6f2 328deg,#18181b 331deg,#5b5957 336deg,#fff 342deg,#8c8b8b 356deg)}
 .bezel{inset:${rim}px;border-radius:${radius + border - rim}px;background:#050507;box-shadow:0 0 0 1px #14141a,inset 0 0 0 2px #26262b}
 .glass{inset:${border}px;width:${width}px;border-radius:${radius}px}
 .island{width:${366 * k}px;height:${108 * k}px;top:${border + 42 * k}px;left:50%;transform:translateX(-50%);border-radius:100px;background:#030304}
 .lens{width:${51 * k}px;aspect-ratio:1;top:${28 * k}px;right:${30 * k}px;border-radius:50%;background:#090916;
 border:${8 * k}px solid #0c0b0f;box-shadow:inset 3px 2px 5px #303253,inset -5px -3px 4px #16203a}
 </style><div class="device">${keys}
 <div class="rim"></div><div class="bezel"></div>
 <img class="glass" src="${image}">${iphone ? '<div class="island"><div class="lens"></div></div>' : ""}</div>`;
}

// Embed every asset. The only coordinates that change with language are
// the framing, the reading edge and the two list crops in layout().
function pageOf(device: Device, lang: Lang, scene: SceneName, file: string, ayah: number) {
  const { width, height } = sizes[device];
  const ar = lang === "ar",
    tablet = device === "ipad";
  const {
    screen,
    dial: [x, y, r, pointer],
    title: [size, margin],
    sky,
  } = layout(device, scene, ar);
  const words = headlines[scene];
  const title = tablet && ar && scene === "04-downloads" ? words.ar.replace(" *", "|*") : words[tablet && !ar ? "wide" : lang];
  const heading = title
    .replaceAll("|", "<br>")
    .replace(/\*([^*]*)\*/g, "<strong>$1</strong>")
    .replace("٥٣", "<bdi>٥٣</bdi>");
  const below = screen[1] < 0;
  const capture = uri(file, "image/webp");
  return `<!doctype html><html dir="${ar ? "rtl" : "ltr"}" lang="${lang}"><meta charset="utf-8">
 <style>
 @font-face{font-family:Headline;src:url("${faces[lang]}")}
 *{box-sizing:border-box}
 html,body{width:${width}px;height:${height}px;overflow:hidden;margin:0}
 body{position:relative;background:${isha.m};color:${isha.ink}}
 svg,img,div,h1{position:absolute;display:block;margin:0}
 svg{inset:0}
 .paper{inset:0;background:url("${paper}") repeat 0 0 / 360px;opacity:.14;mix-blend-mode:overlay}
 h1{inset-inline-start:${tablet ? 144 : device === "android" ? 72 : 92}px;${below ? "bottom" : "top"}:${margin}px;
 font:400 ${size}px/${ar ? 1.46 : 1.04} Headline;letter-spacing:${ar ? "0" : "-.045em"};text-align:start;white-space:nowrap}
 strong{font-weight:inherit;color:${gold}}
 </style><body>
 ${dial(width, height, [ar ? x : width - x, y, r, ar ? pointer : -pointer], ayah, sky)}
 <div class="paper"></div>${frame(device, screen, ar ? 1 : -1, capture)}
 <h1>${heading}</h1></body></html>`;
}

type Render = (device: Device, lang: Lang, scene: SceneName, file: string, ayah: number) => Promise<Buffer>;

/** Share one offline Chromium page across all sizes. Wait for actual shaping
 * and decoding before taking a screenshot, even when a capture is cached. */
export async function compose(draw: (render: Render) => Promise<void>) {
  const browser = await chromium.launch({ args: ["--font-render-hinting=none", "--force-color-profile=srgb"] });
  try {
    const page = await browser.newPage();
    await page.route("**/*", (route) => route.abort());
    await draw(async (device, lang, scene, file, ayah) => {
      const { width, height } = sizes[device];
      await page.setViewportSize({ width, height });
      await page.setContent(pageOf(device, lang, scene, file, ayah));
      const valid = await page.evaluate(async () => {
        const image = document.querySelector("img")!;
        await image.decode();
        await document.fonts.ready;
        const h = document.querySelector("h1")!;
        const box = h.getBoundingClientRect();
        return (
          image.naturalWidth === innerWidth &&
          image.naturalHeight === innerHeight &&
          [...document.fonts].every((f) => f.status === "loaded") &&
          box.x >= 0 &&
          box.right <= innerWidth &&
          box.y >= 0 &&
          box.bottom <= innerHeight
        );
      });
      if (!valid) throw Error(`${file}: check the capture size, font and headline bounds`);
      const png = await page.screenshot({ type: "png", animations: "disabled" });
      return storePng(png, device);
    });
  } finally {
    await browser.close();
  }
}

// The grain of the sky costs most of a PNG. Limit the colours only on the
// finished page, then expand the palette into the stores' 24-bit RGB format.
async function storePng(png: Buffer, device: Device) {
  const palette = await sharp(png).removeAlpha().png({ palette: true, quality: 100, dither: 0, effort: 6 }).toBuffer();
  const { data, info } = await sharp(palette).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const result = await sharp(data, { raw: info }).png({ compressionLevel: 9 }).toBuffer();
  if (device === "android" && result.length >= 2_000_000) throw Error(`AppGallery phone screenshot is ${result.length} bytes`);
  return result;
}
