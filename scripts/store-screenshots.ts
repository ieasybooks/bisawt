// Draws the store images in apps/app/store/screenshots, laid out as
// @ieasybooks/release's README gives: the stores' icons and Google Play's
// feature graphic, drawn as scripts/icons.ts draws the app's icon. Run it after
// a change to the icon, and commit what it writes; the release sends the images
// to the stores.
//
//   bun run store:screenshots
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import sharp from "sharp";
import type { Lang } from "../apps/app/src/i18n.ts";
import { NIGHT, picture } from "./icons.ts";

const OUT = join(import.meta.dirname, "../apps/app/store/screenshots");
const LANGS: Lang[] = ["ar", "en"];

/** Writes `bytes` to `path` under the screenshots, making its folders. */
function write(path: string, bytes: Uint8Array) {
  const file = join(OUT, path);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, bytes);
}

/**
 * The stores' icons, Android's launcher icon on its night sky as a full square, which the stores round
 * themselves; and Google Play's feature graphic, the word alone on the same sky, the same in both languages,
 * without the alpha Google Play refuses in it.
 */
async function art() {
  for (const lang of LANGS) {
    write(`google-play/${lang}/icon.png`, picture({ size: 512, ...NIGHT }));
    write(`appgallery/${lang}/icon.png`, picture({ size: 216, ...NIGHT }));
    const banner = picture({ size: 1024, height: 500, ...NIGHT, width: 0.8, drop: 0.02 });
    write(`google-play/${lang}/feature-graphic.png`, await sharp(banner).removeAlpha().png().toBuffer());
  }
}

if (import.meta.main) {
  await art();
  console.log(`store images in ${OUT}`);
}
