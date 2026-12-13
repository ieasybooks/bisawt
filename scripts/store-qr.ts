// Draws the QR codes the app page (/ar/app, /en/app) shows on wide windows,
// for a listener at a computer to scan with their phone: each leads to that
// page in its language, which sends the phone on to its store. Dark modules in
// the day sky's ink on its horizon, inside the quiet zone scanners need, so
// they read the same in every theme. As Shawared's. Run it after changing the
// site's address (SITE) or the day sky, and commit what it writes; the
// unit checks fail until then.
//
//   bun scripts/store-qr.ts
import qrcode from "qrcode-generator";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { LANGS, type Lang } from "../apps/app/src/i18n";
import { paths } from "../apps/app/src/paths";
import { SITE } from "../apps/app/src/site";
import { STATIC_SKY } from "../apps/app/src/theme/sky";
import { REPO } from "./catalog/paths.ts";

/** The modules of light around a code that the standard asks for. */
const QUIET = 4;

export const QR_DIR = join(REPO, "apps/app/assets/stores");
export const qrFile = (lang: Lang) => `qr-${lang}.svg`;
/** What each language's code holds: the app page's address in it. */
export const qrText = (lang: Lang) => SITE + paths.app(lang);

/** A QR code of `text` as an SVG, one unit a module, its dark modules drawn as runs along each row. */
export function drawQr(text: string): string {
  const qr = qrcode(0, "M");
  qr.addData(text, "Byte");
  qr.make();
  const n = qr.getModuleCount();
  const side = n + 2 * QUIET;
  const runs: string[] = [];
  for (let row = 0; row < n; row++) {
    for (let col = 0; col < n;) {
      if (!qr.isDark(row, col)) {
        col++;
        continue;
      }
      let end = col;
      while (end < n && qr.isDark(row, end)) end++;
      runs.push(`M${col + QUIET} ${row + QUIET}h${end - col}v1h${col - end}z`);
      col = end;
    }
  }
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${side} ${side}" shape-rendering="crispEdges">`,
    `<rect width="${side}" height="${side}" fill="${STATIC_SKY.h}"/>`,
    `<path fill="${STATIC_SKY.ink}" d="${runs.join("")}"/>`,
    `</svg>`,
    ``,
  ].join("\n");
}

if (import.meta.main) {
  mkdirSync(QR_DIR, { recursive: true });
  for (const lang of LANGS) writeFileSync(join(QR_DIR, qrFile(lang)), drawQr(qrText(lang)));
  console.log(`${LANGS.map(qrFile).join(", ")} in ${QR_DIR}`);
}
