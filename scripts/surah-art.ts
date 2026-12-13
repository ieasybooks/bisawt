// Draws the 114 pictures of the surahs: each surah's name in New Madina on the
// Sky theme's morning sky (the mocks' Sky), with Skia's WebAssembly build, the
// engine the app draws its ayat with. Link previews show them as PNGs from
// apps/app/assets, where the web release takes them (src/pages.ts); the phones'
// lock screen and the car show the same as WebP, which the player's module
// bundles from modules/bisawt-player/artwork (a tenth of a megabyte each way
// would be 2 MB in each app; WebP at 90 keeps them under 0.8 MB, alike to the eye).
//   bun scripts/surah-art.ts
import { SURAHS } from "@bisawt/catalog";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { PICTURE_SIZE as SIZE, surahPicture } from "../apps/app/src/pages.ts";
import { SKIES, STOPS, gradientOf } from "../apps/app/src/theme/sky.ts";
import { loadCanvasKit } from "./canvaskit.ts";

/** The name's widest, as a share of the picture. */
const WIDTH = 0.62;
/** The largest the name is set, for short names such as «ق». */
const MAX_FONT = 170;
/** A name of two words («آل عمران») gets a quarter-em space; New Madina's own is a tenth. */
const SPACE = 0.25;

const APP = join(import.meta.dirname, "../apps/app");
const require = createRequire(join(APP, "package.json"));
const CK = await loadCanvasKit();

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

function picture(name: string, format: "png" | "webp"): Uint8Array {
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
      gradientOf(sky).map((c) => CK.parseColorString(c)),
      [...STOPS],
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
  const image = surface.makeImageSnapshot();
  const bytes = format === "png" ? image.encodeToBytes()! : image.encodeToBytes(CK.ImageFormat.WEBP, 90)!;
  image.delete();
  paint.delete();
  surface.delete();
  return bytes;
}

const ARTWORK = join(APP, "modules/bisawt-player/artwork");
/** As the players name them: Core/Artwork.swift and core/Artwork.kt, whose tests find each one here. */
const artworkName = (surah: number) => `${String(surah).padStart(3, "0")}.webp`;
mkdirSync(ARTWORK, { recursive: true });
SURAHS.forEach((surah, i) => {
  const file = join(APP, "assets", surahPicture(i + 1));
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, picture(surah.ar, "png"));
  writeFileSync(join(ARTWORK, artworkName(i + 1)), picture(surah.ar, "webp"));
});
console.log(`${SURAHS.length} pictures in apps/app/assets/surahs and apps/app/modules/bisawt-player/artwork`);
