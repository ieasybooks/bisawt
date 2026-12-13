import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "vitest";
import { LANGS } from "../apps/app/src/i18n";
import { drawQr, QR_DIR, qrFile, qrText } from "./store-qr.ts";

test("each language's QR code holds the app page's address in it, as the site has it now", () => {
  for (const lang of LANGS) {
    expect(qrText(lang)).toMatch(new RegExp(`/${lang}/app$`));
    // Redraw with bun scripts/store-qr.ts after the site's address or the day sky changes.
    expect(readFileSync(join(QR_DIR, qrFile(lang)), "utf8"), lang).toBe(drawQr(qrText(lang)));
  }
});
