// Draws the 114 pictures the lock screen and the car show: each surah's name
// in New Madina on the Sky theme's morning sky (the mocks' Sky), with Skia's
// WebAssembly build, the engine the app draws its ayat with. They go to
// apps/app/assets/surahs/<surah, 3 digits>.png, for the native players to
// bundle.
//   bun scripts/surah-art.ts
import { SURAHS } from "@bisawt/catalog";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { SKIES } from "../apps/app/src/theme/sky.ts";

/** A square big enough for the largest lock-screen and car artwork. */
const SIZE = 600;
/** The name's widest, as a share of the picture. */
const WIDTH = 0.62;
/** The largest the name is set, for short names such as «ق». */
const MAX_FONT = 170;
/** A name of two words («آل عمران») gets a quarter-em space; New Madina's own is a tenth. */
const SPACE = 0.25;

const app = new URL("../apps/app/", import.meta.url);
const require = createRequire(new URL("package.json", app));
const skia = require.resolve("@shopify/react-native-skia/package.json");
const canvaskit = createRequire(skia).resolve("canvaskit-wasm/bin/full/canvaskit.js");
const CanvasKitInit = createRequire(skia)(canvaskit);
const CK = await CanvasKitInit({ locateFile: (file: string) => join(dirname(canvaskit), file) });

const font = readFileSync(require.resolve("@bisawt/justify/madina.otf"));
const fonts = CK.TypefaceFontProvider.Make();
fonts.registerFont(font.buffer.slice(font.byteOffset, font.byteOffset + font.byteLength), "DigitalKhatt");
const sky = SKIES.duha;

/** One word of a name, laid out at `size`. */
function word(text: string, size: number) {
  const style = new CK.ParagraphStyle({
    textStyle: { color: CK.parseColorString(sky.ink), fontFamilies: ["DigitalKhatt"], fontSize: size },
    textDirection: CK.TextDirection.RTL,
    // Laid out in a line far wider than the word, which would otherwise sit at its right end.
    textAlign: CK.TextAlign.Left,
  });
  const builder = CK.ParagraphBuilder.MakeFromFontProvider(style, fonts);
  builder.addText(text);
  const paragraph = builder.build();
  paragraph.layout(1e5);
  return paragraph;
}

function picture(name: string): Uint8Array {
  const words = name.split(" ");
  // Measure at a reference size, then set the name to fill its width.
  const natural = words.map((w) => word(w, 100));
  const naturalWidth = natural.reduce((sum, p) => sum + p.getMaxIntrinsicWidth(), 0) + SPACE * 100 * (words.length - 1);
  natural.forEach((p) => p.delete());
  const size = Math.min(MAX_FONT, (100 * SIZE * WIDTH) / naturalWidth);
  const laid = words.map((w) => word(w, size));
  const total = laid.reduce((sum, p) => sum + p.getMaxIntrinsicWidth(), 0) + SPACE * size * (words.length - 1);

  const surface = CK.MakeSurface(SIZE, SIZE)!;
  const canvas = surface.getCanvas();
  const paint = new CK.Paint();
  paint.setShader(
    CK.Shader.MakeLinearGradient(
      [0, 0],
      [0, SIZE],
      [sky.t, sky.m, sky.l, sky.h].map((c) => CK.parseColorString(c)),
      [0, 0.5, 0.93, 1],
      CK.TileMode.Clamp,
    ),
  );
  canvas.drawRect(CK.XYWHRect(0, 0, SIZE, SIZE), paint);
  // Right to left; each word's box is 2.2 em tall (New Madina's ascent and descent), its letters sit near its middle.
  let x = (SIZE + total) / 2;
  for (const p of laid) {
    x -= p.getMaxIntrinsicWidth();
    canvas.drawParagraph(p, x, SIZE / 2 - p.getHeight() * 0.56);
    x -= SPACE * size;
    p.delete();
  }
  surface.flush();
  const png = surface.makeImageSnapshot().encodeToBytes()!;
  paint.delete();
  surface.delete();
  return png;
}

const out = new URL("assets/surahs/", app);
mkdirSync(out, { recursive: true });
SURAHS.forEach((surah, i) => writeFileSync(new URL(`${String(i + 1).padStart(3, "0")}.png`, out), picture(surah.ar)));
console.log(`${SURAHS.length} pictures in apps/app/assets/surahs`);
